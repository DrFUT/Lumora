//! Unified in-process playback service; no executable, pipe or HTTP engine port.
use crate::native_player::{
    engine::{EngineEvent, Mpv, command_parts},
    history::History,
    windows,
};
use crate::{AppErrorPayload, BridgePaths, dispatch, owned_paths, player::WebDavGatewayManager};
use serde_json::{Value, json};
use std::{
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter};
#[derive(Default)]
pub struct PlayerManager {
    current: Mutex<Option<Arc<Runtime>>>,
    open_gate: Mutex<()>,
    requests: AtomicU64,
    closing: AtomicBool,
}
struct GatewayLease {
    manager: WebDavGatewayManager,
    url: String,
}
impl Drop for GatewayLease {
    fn drop(&mut self) {
        self.manager.stop(&self.url);
    }
}
struct Runtime {
    tx: mpsc::SyncSender<Request>,
    join: Mutex<Option<thread::JoinHandle<()>>>,
    snapshot: Arc<Mutex<Value>>,
}
enum Request {
    Control(Value, mpsc::Sender<Result<Value, String>>),
    Close(&'static str),
}
impl Runtime {
    fn close(&self, reason: &'static str) {
        let _ = self.tx.send(Request::Close(reason));
        if let Some(join) = self.join.lock().unwrap().take() {
            let _ = join.join();
        }
    }
}
fn failed(message: impl Into<String>) -> AppErrorPayload {
    AppErrorPayload {
        code: "PLAYBACK_START_FAILED".into(),
        message: message.into(),
    }
}
fn idle() -> Value {
    json!({"schemaVersion":1,"state":"idle","session_id":null,"context":null,"engine":{}})
}
impl PlayerManager {
    pub fn status(&self) -> Value {
        self.current
            .lock()
            .unwrap()
            .as_ref()
            .map(|r| r.snapshot.lock().unwrap().clone())
            .unwrap_or_else(idle)
    }
    pub fn shutdown(&self) {
        self.closing.store(true, Ordering::SeqCst);
        self.close_player("shutdown");
    }
    pub fn cancel_pending_open(&self) -> u64 {
        self.requests.fetch_add(1, Ordering::SeqCst) + 1
    }
    pub fn close_window(&self, app: &AppHandle, ticket: u64) {
        let _gate = self.open_gate.lock().unwrap();
        if self.requests.load(Ordering::SeqCst) != ticket || self.closing.load(Ordering::SeqCst) {
            return;
        }
        if let Some(r) = self.current.lock().unwrap().take() {
            r.close("user");
        }
        let _ = windows::hide(app);
    }
    pub fn close_player(&self, reason: &'static str) {
        self.cancel_pending_open();
        let _gate = self.open_gate.lock().unwrap();
        if let Some(r) = self.current.lock().unwrap().take() {
            r.close(reason);
        }
    }
    pub fn control(&self, command: Value) -> Result<Value, String> {
        let runtime = self
            .current
            .lock()
            .unwrap()
            .clone()
            .ok_or("no_playback_session")?;
        let snapshot = runtime.snapshot.lock().unwrap().clone();
        validate_envelope(&command, &snapshot)?;
        let (tx, rx) = mpsc::channel();
        runtime
            .tx
            .try_send(Request::Control(command, tx))
            .map_err(|_| "playback_queue_full_or_closed")?;
        rx.recv_timeout(Duration::from_secs(10))
            .map_err(|_| "playback_control_timeout".to_string())?
    }
    fn launch(
        &self,
        app: AppHandle,
        paths: BridgePaths,
        data: Value,
        ticket: u64,
        lease: Option<GatewayLease>,
        expected: Option<Value>,
    ) -> Result<Value, String> {
        let _gate = self.open_gate.lock().map_err(|_| "playback_open_lock")?;
        if self.closing.load(Ordering::SeqCst) {
            return Err("application_closing".into());
        }
        if self.requests.load(Ordering::SeqCst) != ticket {
            return Err("superseded_open_request".into());
        }
        check_expected(&self.status(),expected.as_ref())?;
        if let Some(old) = self.current.lock().unwrap().take() {
            old.close("replaced");
        }
        let uri = data["location"]["uri"]
            .as_str()
            .ok_or("media_uri_missing")?;
        let url = url::Url::parse(uri).map_err(|_| "invalid_media_uri")?;
        if !["file", "http", "https"].contains(&url.scheme())
            || !url.username().is_empty()
            || url.password().is_some()
        {
            return Err("unsupported_media_uri".into());
        }
        let local = url.scheme() == "file";
        let media = if local {
            url.to_file_path()
                .map_err(|_| "invalid_local_media")?
                .to_string_lossy()
                .into_owned()
        } else {
            uri.to_string()
        };
        let title = if local {
            Path::new(&media)
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| "Lumora Cinema".into())
        } else {
            url.path_segments()
                .and_then(|mut p| p.next_back())
                .unwrap_or("Lumora Cinema")
                .to_string()
        };
        let dll = libmpv_path(&paths)?;
        let (host, video) = windows::ensure(&app, &title)?;
        let snapshot = Arc::new(Mutex::new(
            json!({"schemaVersion":1,"state":"opening","session_id":new_uuid()?,"context":data["context"],"media":data["media"],"engine":{},"history_saved":false,"native_pid":std::process::id(),"host_hwnd":host,"video_hwnd":video,"libmpv_path":dll}),
        ));
        let (tx, rx) = mpsc::sync_channel(64);
        let (ready_tx, ready_rx) = mpsc::sync_channel(1);
        let out = snapshot.clone();
        let actor_app = app.clone();
        let join = thread::Builder::new()
            .name("lumora-libmpv".into())
            .spawn(move || {
                let _media_transport = lease;
                let result = actor(
                    actor_app.clone(),
                    paths.db_path,
                    dll,
                    video,
                    media,
                    local,
                    data,
                    rx,
                    out.clone(),
                    ready_tx.clone(),
                );
                if let Err(error) = result {
                    log::error!("[native-player] actor failed: {error}");
                    let mut state = out.lock().unwrap();
                    state["state"] = json!("error");
                    state["error"] = json!({"code":"NATIVE_PLAYBACK_FAILED","retryable":true});
                    state["updated_at"]=json!(SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64);
                    crate::jarvis::player_api::publish(&actor_app,&state);
                    let _ = actor_app.emit("lumora-playback-state", &*state);
                    let _ = actor_app.emit("lumora-playback", &*state);
                    let _ = ready_tx.try_send(Err(error));
                }
            })
            .map_err(|_| "engine_thread_start_failed")?;
        let runtime = Arc::new(Runtime {
            tx,
            join: Mutex::new(Some(join)),
            snapshot,
        });
        *self.current.lock().unwrap() = Some(runtime.clone());
        let until = Instant::now() + Duration::from_secs(25);
        let readiness = loop {
            if self.closing.load(Ordering::SeqCst) || self.requests.load(Ordering::SeqCst) != ticket
            {
                break Err("superseded_or_closing".into());
            }
            match ready_rx.recv_timeout(Duration::from_millis(100)) {
                Ok(v) => break v,
                Err(mpsc::RecvTimeoutError::Timeout) if Instant::now() < until => continue,
                _ => break Err("native_playback_start_timeout".into()),
            }
        };
        match readiness {
            Ok(state) => Ok(
                json!({"ok":true,"backend":"lumora-player","engineMode":"in-process","historySaved":true,"historyEvent":state["historyEvent"],"playback":state}),
            ),
            Err(error) => {
                runtime.close("shutdown");
                *self.current.lock().unwrap() = None;
                let _ = windows::hide(&app);
                Err(error)
            }
        }
    }
}
fn validate_envelope(command: &Value, snapshot: &Value) -> Result<(), String> {
    let obj = command.as_object().ok_or("invalid_command")?;
    if obj.len() != 5
        || command["schemaVersion"] != 1
        || command["session_id"] != snapshot["session_id"]
    {
        return Err("stale_or_invalid_session".into());
    }
    if command["request_id"]
        .as_str()
        .filter(|s| valid_uuid(s))
        .is_none()
    {
        return Err("invalid_request_id".into());
    }
    command_parts(
        command["action"].as_str().ok_or("action_missing")?,
        &command["args"],
    )?;
    Ok(())
}
fn libmpv_path(paths: &BridgePaths) -> Result<PathBuf, String> {
    let resource = Path::new(&paths.host)
        .parent()
        .and_then(Path::parent)
        .ok_or("resource_root_missing")?
        .join("player-p0/deps/mpv-dev/libmpv-2.dll");
    let path = if cfg!(debug_assertions) {
        std::env::var_os("LUMORA_LIBMPV_DLL")
            .map(PathBuf::from)
            .unwrap_or(resource)
    } else {
        resource
    };
    if !path.is_absolute() || !path.is_file() {
        return Err("controlled_libmpv_missing".into());
    }
    std::fs::canonicalize(path).map_err(|_| "libmpv_path_invalid".into())
}
struct Journal {
    history: History,
    session: Value,
    context: Value,
    sequence: u64,
    started: bool,
    terminal: bool,
    last_start: Value,
}
impl Journal {
    fn record(&mut self, kind: &str, payload: Value) -> Result<Value, String> {
        let event = json!({"schemaVersion":1,"event_id":new_uuid()?,"session_id":self.session,"sequence":self.sequence+1,"occurred_at":utc_now(),"context":self.context,"type":kind,"payload":payload});
        self.history.record(&event)?;
        self.sequence += 1;
        if kind == "started" {
            self.started = true;
            self.last_start = event.clone();
        }
        if ["ended", "stopped", "error"].contains(&kind) {
            self.terminal = true;
        }
        Ok(event)
    }
    fn state(&mut self, state: &str) -> Result<(), String> {
        self.record("stateChanged", json!({"state":state}))?;
        Ok(())
    }
}
fn publish(
    app: &AppHandle,
    out: &Arc<Mutex<Value>>,
    journal: &Journal,
    state: &str,
    engine: Value,
) {
    let mut snapshot = out.lock().unwrap();
    snapshot["state"] = json!(state);
    snapshot["engine"] = engine;
    snapshot["history_saved"] = json!(journal.started);
    snapshot["sequence"] = json!(journal.sequence);
    snapshot["historyEvent"] = journal.last_start.clone();
    snapshot["updated_at"]=json!(SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64);
    crate::jarvis::player_api::publish(app,&snapshot);
    let _ = app.emit("lumora-playback-state", &*snapshot);
    let _ = app.emit("lumora-playback", &*snapshot);
}
fn actor(
    app: AppHandle,
    db: String,
    dll: PathBuf,
    hwnd: u64,
    media: String,
    local: bool,
    data: Value,
    rx: mpsc::Receiver<Request>,
    out: Arc<Mutex<Value>>,
    ready: mpsc::SyncSender<Result<Value, String>>,
) -> Result<(), String> {
    let mut j = Journal {
        history: History::open(&db)?,
        session: out.lock().unwrap()["session_id"].clone(),
        context: data["context"].clone(),
        sequence: 0,
        started: false,
        terminal: false,
        last_start: Value::Null,
    };
    j.state("opening")?;
    let mut mpv = match Mpv::open(&dll, hwnd) {
        Ok(m) => m,
        Err(error) => {
            j.record(
                "error",
                json!({"code":"ENGINE_OPEN_FAILED","retryable":true}),
            )?;
            return Err(error);
        }
    };
    // Auth and origin-restricted redirects remain in the existing media-byte gateway.
    if let Err(e) = mpv.command(&["loadfile".into(), media]) {
        j.record(
            "error",
            json!({"code":"ENGINE_OPEN_FAILED","retryable":true}),
        )?;
        return Err(e);
    }
    let mut state = "opening".to_string();
    let mut loaded = false;
    let mut restarted = false;
    let mut last_update = Instant::now() - Duration::from_secs(1);
    let mut last_progress = Instant::now();
    let mut stats = Value::Null;
    let mut sent_ready = false;
    let mut metrics: Option<crate::native_player::metrics::Metrics> = None;
    let mut last_stats = Instant::now();
    loop {
        match rx.recv_timeout(Duration::from_millis(20)) {
            Ok(Request::Close(reason)) => {
                if j.started && !j.terminal {
                    let e = mpv.snapshot();
                    if let Some(pos) = e["position_sec"].as_f64() {
                        j.record(
                            "progress",
                            json!({"position_sec":pos.max(0.),"duration_sec":e["duration_sec"]}),
                        )?;
                    }
                }
                if !j.terminal {
                    j.record("stopped", json!({"reason":reason}))?;
                    state = "stopped".into();
                }
                publish(&app, &out, &j, &state, mpv.snapshot());
                break;
            }
            Ok(Request::Control(command, reply)) => {
                let result = (|| {
                    validate_envelope(&command, &out.lock().unwrap())?;
                    let action = command["action"].as_str().unwrap();
                    if j.terminal && !action.starts_with("query") {
                        return Err("terminal_session".into());
                    }
                    let parts = command_parts(action, &command["args"])?;
                    if action == "seek" {
                        if let (Some(pos), Some(duration)) = (
                            command["args"]["position_sec"].as_f64(),
                            mpv.number("duration"),
                        ) {
                            if pos > duration {
                                return Err("seek_exceeds_duration".into());
                            }
                        }
                    }
                    if action == "selectTrack" && !command["args"]["track_id"].is_null() {
                        let e = mpv.snapshot();
                        if !e["tracks"].as_array().is_some_and(|ts| {
                            ts.iter().any(|t| {
                                t["type"] == command["args"]["track_type"]
                                    && t["id"] == command["args"]["track_id"]
                            })
                        }) {
                            return Err("track_not_found".into());
                        }
                    }
                    let final_progress = if action == "stop" {
                        Some(mpv.snapshot())
                    } else {
                        None
                    };
                    mpv.command(&parts)?;
                    if action == "stop" && !j.terminal {
                        if j.started {
                            let e = final_progress.as_ref().expect("stop snapshot");
                            if let Some(pos) = e["position_sec"].as_f64() {
                                j.record(
                                    "progress",
                                    json!({"position_sec":pos,"duration_sec":e["duration_sec"]}),
                                )?;
                            }
                        }
                        j.record("stopped", json!({"reason":"user"}))?;
                        state = "stopped".into();
                    }
                    if command["args"]["include_runtime_stats"] == true {
                        stats = mpv.stats(local);
                        let sampler =
                            metrics.get_or_insert_with(crate::native_player::metrics::Metrics::new);
                        if let Some(values) = sampler.sample().as_object() {
                            for (k, v) in values {
                                stats[k] = v.clone();
                            }
                        }
                        last_stats = Instant::now();
                    }
                    let mut e = mpv.snapshot();
                    e["runtime_stats"] = stats.clone();
                    publish(&app, &out, &j, &state, e);
                    Ok(out.lock().unwrap().clone())
                })();
                let _ = reply.send(result);
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
        if metrics.is_some() && last_stats.elapsed() > Duration::from_secs(3) {
            metrics.take();
        }
        // Drain bounded batches; all event data is copied before the next libmpv call.
        for _ in 0..64 {
            match mpv.poll() {
                Some(EngineEvent::Loaded) => loaded = true,
                Some(EngineEvent::Restart) => {
                    loaded = true;
                    restarted = true;
                }
                Some(EngineEvent::Ended(reason, error)) if !j.terminal => {
                    let next = if reason == 0 {
                        "ended"
                    } else if reason == 4 || error < 0 {
                        "error"
                    } else {
                        "stopped"
                    };
                    let payload = match next {
                        "ended" => json!({"reason":"eof"}),
                        "error" => json!({"code":"ENGINE_PLAYBACK_FAILED","retryable":true}),
                        _ => json!({"reason":"user"}),
                    };
                    j.record(next, payload)?;
                    state = next.into();
                }
                Some(EngineEvent::Log(line)) => {
                    log::info!("[native-player pid={}] {line}", std::process::id())
                }
                Some(EngineEvent::Shutdown) => break,
                None => break,
                _ => {}
            }
        }
        if loaded && restarted && !j.terminal {
            let paused = mpv.property("pause").as_deref() == Some("yes");
            let next = if paused { "paused" } else { "playing" };
            if state != next {
                j.state(next)?;
                state = next.into();
            }
            if next == "playing" && !j.started {
                j.record("started",json!({"played_at":SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs()}))?;
            }
            if j.started && last_progress.elapsed() >= Duration::from_millis(500) {
                if let Some(pos) = mpv.number("time-pos") {
                    j.record(
                        "progress",
                        json!({"position_sec":pos.max(0.),"duration_sec":mpv.number("duration")}),
                    )?;
                }
                last_progress = Instant::now();
            }
        }
        if last_update.elapsed() >= Duration::from_millis(250) {
            let mut e = mpv.snapshot();
            e["runtime_stats"] = stats.clone();
            publish(&app, &out, &j, &state, e);
            last_update = Instant::now();
        }
        if !sent_ready && (j.started || j.terminal) {
            publish(&app, &out, &j, &state, mpv.snapshot());
            let _ = ready.try_send(if j.started {
                Ok(out.lock().unwrap().clone())
            } else {
                Err("playback_ended_before_start".into())
            });
            sent_ready = true;
        }
    }
    drop(mpv);
    log::info!(
        "[native-player pid={}] libmpv disposed before HWND hide",
        std::process::id()
    );
    Ok(())
}
pub async fn open_guarded(
    manager: Arc<PlayerManager>,
    app: AppHandle,
    paths: BridgePaths,
    gateway: WebDavGatewayManager,
    work_id: Option<Value>,
    episode_id: Option<Value>,
    media_file_id: Option<Value>,
    expected: Option<Value>,
) -> Result<Value, AppErrorPayload> {
    if manager.closing.load(Ordering::SeqCst) {
        return Err(failed("application_closing"));
    }
    let ticket = manager.requests.fetch_add(1, Ordering::SeqCst) + 1;
    let work_id = work_id.map(|v| {
        if v.is_number() {
            json!(v.to_string())
        } else {
            v
        }
    });
    let mut data=dispatch(owned_paths(&paths),json!({"cmd":"play_resolve","args":{"workId":work_id,"episodeId":episode_id,"mediaFileId":media_file_id}}).to_string()).await?;
    let c=&data["context"];let id=format!("{}:{}",c["work_kind"].as_str().unwrap_or(""),c["work_id"]);
    let detail=dispatch(owned_paths(&paths),json!({"cmd":"work_get","args":{"id":id}}).to_string()).await?;
    data["media"]=json!({"mediaId":id,"title":detail["work"]["title"],"mediaType":data["context"]["work_kind"]});
    let lease = if data["location"]["type"] == "webdav" {
        let gw = gateway.clone();
        let node = paths.node_bin.clone();
        let script = paths.gateway_script.clone();
        let config = data["gateway"].clone();
        Some(
            tauri::async_runtime::spawn_blocking(move || {
                gw.start(Path::new(&node), Path::new(&script), &config)
                    .map(|url| GatewayLease { manager: gw, url })
            })
            .await
            .map_err(|_| failed("media_gateway_worker_failed"))?
            .map_err(failed)?,
        )
    } else {
        None
    };
    if let Some(lease) = &lease {
        data["location"]["uri"] = json!(lease.url);
    }
    data.as_object_mut()
        .ok_or_else(|| failed("invalid_play_resolve"))?
        .remove("gateway");
    tauri::async_runtime::spawn_blocking(move || manager.launch(app, paths, data, ticket, lease, expected))
        .await
        .map_err(|_| failed("native_playback_worker_failed"))?
        .map_err(failed)
}
fn valid_uuid(s: &str) -> bool {
    s.len() == 36
        && s.chars().enumerate().all(|(i, c)| {
            if [8, 13, 18, 23].contains(&i) {
                c == '-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
}
#[repr(C)]
struct Guid {
    a: u32,
    b: u16,
    c: u16,
    d: [u8; 8],
}
#[link(name = "ole32")]
unsafe extern "system" {
    fn CoCreateGuid(out: *mut Guid) -> i32;
}
fn new_uuid() -> Result<String, String> {
    let mut g = Guid {
        a: 0,
        b: 0,
        c: 0,
        d: [0; 8],
    };
    if unsafe { CoCreateGuid(&mut g) } < 0 {
        return Err("uuid_failed".into());
    }
    Ok(format!(
        "{:08x}-{:04x}-{:04x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        g.a, g.b, g.c, g.d[0], g.d[1], g.d[2], g.d[3], g.d[4], g.d[5], g.d[6], g.d[7]
    ))
}
#[repr(C)]
struct SystemTimeUtc {
    year: u16,
    month: u16,
    weekday: u16,
    day: u16,
    hour: u16,
    minute: u16,
    second: u16,
    millis: u16,
}
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetSystemTime(out: *mut SystemTimeUtc);
}
fn utc_now() -> String {
    let mut t = SystemTimeUtc {
        year: 0,
        month: 0,
        weekday: 0,
        day: 0,
        hour: 0,
        minute: 0,
        second: 0,
        millis: 0,
    };
    unsafe { GetSystemTime(&mut t) };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        t.year, t.month, t.day, t.hour, t.minute, t.second, t.millis
    )
}

#[cfg(test)]
mod native_tests {
    use super::*;
    #[test]
    fn close_invalidates_a_resolving_open() {
        let manager = PlayerManager::default();
        let ticket = manager.requests.fetch_add(1, Ordering::SeqCst) + 1;
        manager.close_player("user");
        assert_ne!(
            manager.requests.load(Ordering::SeqCst),
            ticket,
            "closed media resolution must not reopen windows"
        );
    }
    #[test]
    fn session_and_command_validation_precedes_dispatch() {
        let id = new_uuid().unwrap();
        let snapshot = json!({"session_id":id});
        let command = json!({"schemaVersion":1,"session_id":id,"request_id":new_uuid().unwrap(),"action":"pause","args":{}});
        assert!(validate_envelope(&command, &snapshot).is_ok());
        let mut old = command.clone();
        old["session_id"] = json!(new_uuid().unwrap());
        assert!(validate_envelope(&old, &snapshot).is_err());
        let mut unknown = command.clone();
        unknown["action"] = json!("run");
        assert!(validate_envelope(&unknown, &snapshot).is_err());
        let mut extra = command.clone();
        extra["unexpected"] = json!(true);
        assert!(validate_envelope(&extra, &snapshot).is_err());
        let mut bad = command;
        bad["request_id"] = json!("x");
        assert!(validate_envelope(&bad, &snapshot).is_err());
    }
    #[test]
    fn uuids_and_utc_timestamps_satisfy_existing_history_envelope() {
        let a = new_uuid().unwrap();
        let b = new_uuid().unwrap();
        assert!(valid_uuid(&a));
        assert_ne!(a, b);
        let t = utc_now();
        assert_eq!(t.len(), 24);
        assert!(t.ends_with('Z'));
        assert_eq!(&t[10..11], "T");
    }
}

#[cfg(test)] mod jarvis_guard_tests {
 use super::*;
 #[test] fn approval_guard_distinguishes_missing_and_explicit_idle(){let raw=json!({"session_id":"one"});assert!(check_expected(&raw,None).is_ok());assert!(check_expected(&raw,Some(&Value::Null)).is_err());assert!(check_expected(&raw,Some(&json!("one"))).is_ok());assert!(check_expected(&raw,Some(&json!("two"))).is_err());}
}

fn check_expected(snapshot:&Value,expected:Option<&Value>)->Result<(),String>{if let Some(session)=expected{if !session.is_null()&&!session.is_string(){return Err("invalid_expected_session".into())}if snapshot["session_id"]!=*session{return Err("expected_session_changed".into())}}Ok(())}
pub fn request_uuid()->Result<String,String>{new_uuid()}
pub async fn open(manager:Arc<PlayerManager>,app:AppHandle,paths:BridgePaths,gateway:WebDavGatewayManager,work_id:Option<Value>,episode_id:Option<Value>,media_file_id:Option<Value>)->Result<Value,AppErrorPayload>{open_guarded(manager,app,paths,gateway,work_id,episode_id,media_file_id,None).await}
