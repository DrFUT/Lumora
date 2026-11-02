//! Lumora business playback port. P1 owns window/engine; service owns history.
use crate::{AppErrorPayload, BridgePaths, dispatch, owned_paths, player::WebDavGatewayManager};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter};
#[path = "../../player-p1/host/tauri-window/src/child_job.rs"]
mod child_job;
#[derive(Default)]
pub struct PlayerManager {
    current: Mutex<Option<Arc<Process>>>,
    open_gate: Mutex<()>,
    epoch: Arc<AtomicU64>,
    requests: AtomicU64,
    accepted: AtomicU64,
    closing: AtomicBool,
    inflight: AtomicU64,
}
struct OpenOperation(Arc<PlayerManager>);
impl Drop for OpenOperation {
    fn drop(&mut self) {
        self.0.inflight.fetch_sub(1, Ordering::SeqCst);
    }
}
struct Process {
    _job: child_job::ChildJob,
    child: Mutex<Child>,
    input: Mutex<Option<ChildStdin>>,
    snapshot: Mutex<Value>,
    pending: Mutex<HashMap<String, mpsc::Sender<Result<Value, String>>>>,
    gateway: WebDavGatewayManager,
    url: Option<String>,
}
fn failed(message: impl Into<String>) -> AppErrorPayload {
    AppErrorPayload {
        code: "PLAYBACK_START_FAILED".into(),
        message: message.into(),
    }
}
fn write(p: &Process, m: &Value) -> Result<(), String> {
    let mut slot = p.input.lock().map_err(|_| "player_pipe_lock")?;
    let out = slot.as_mut().ok_or("player_disconnected")?;
    writeln!(out, "{m}")
        .and_then(|_| out.flush())
        .map_err(|_| "player_pipe_closed".into())
}
impl Process {
    fn close(&self) {
        let _ = write(self, &json!({"schemaVersion":1,"kind":"close"}));
        self.input.lock().unwrap().take();
        let mut child = self.child.lock().unwrap();
        let until = Instant::now() + Duration::from_secs(8);
        while child.try_wait().ok().flatten().is_none() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(25));
        }
        if child.try_wait().ok().flatten().is_none() {
            let _ = child.kill();
        }
        let _ = child.wait();
        if let Some(url) = &self.url {
            self.gateway.stop(url);
        }
    }
}
impl PlayerManager {
    pub fn shutdown(&self) {
        self.closing.store(true, Ordering::SeqCst);
        let until = Instant::now() + Duration::from_secs(15);
        while self.inflight.load(Ordering::SeqCst) > 0 && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(20));
        }
        let _opening = self.open_gate.lock().unwrap();
        self.epoch.fetch_add(1, Ordering::SeqCst);
        if let Ok(mut slot) = self.current.lock() {
            if let Some(p) = slot.take() {
                p.close();
            }
        }
    }
    pub fn status(&self) -> Value {
        self.current.lock().ok().and_then(|slot|slot.as_ref().map(|p|p.snapshot.lock().unwrap().clone())).unwrap_or(json!({"schemaVersion":1,"state":"idle","session_id":null,"context":null,"engine":{}}))
    }
    pub fn control(&self, command: Value) -> Result<Value, String> {
        let p = self
            .current
            .lock()
            .map_err(|_| "player_lock")?
            .clone()
            .ok_or("no_playback_session")?;
        let snapshot = p.snapshot.lock().unwrap().clone();
        if command["schemaVersion"] != 1 || command["session_id"] != snapshot["session_id"] {
            return Err("stale_or_invalid_session".into());
        }
        let id = command["request_id"]
            .as_str()
            .filter(|v| v.len() == 36)
            .ok_or("invalid_request_id")?
            .to_owned();
        let (tx, rx) = mpsc::channel();
        {
            let mut pending = p.pending.lock().unwrap();
            if pending.contains_key(&id) {
                return Err("request_in_flight".into());
            }
            pending.insert(id.clone(), tx);
        }
        if let Err(e) = write(
            &p,
            &json!({"schemaVersion":1,"kind":"control","command":command}),
        ) {
            p.pending.lock().unwrap().remove(&id);
            return Err(e);
        }
        let result = rx
            .recv_timeout(Duration::from_secs(10))
            .map_err(|_| "player_control_timeout".to_string());
        p.pending.lock().unwrap().remove(&id);
        result?
    }
    fn launch(
        &self,
        app: AppHandle,
        paths: BridgePaths,
        gateway: WebDavGatewayManager,
        request: Value,
        url: Option<String>,
        ticket: u64,
    ) -> Result<Value, String> {
        // The open lock serializes rapid switches, including startup and shutdown.
        let _opening = self.open_gate.lock().map_err(|_| "player_open_lock")?;
        if self.closing.load(Ordering::SeqCst) {
            return Err("application_closing".into());
        }
        if self.accepted.load(Ordering::SeqCst) != ticket {
            return Err("superseded_open_request".into());
        }
        let epoch = self.epoch.fetch_add(1, Ordering::SeqCst) + 1;
        let generation = self.epoch.clone();
        let previous = self.current.lock().map_err(|_| "player_lock")?.take();
        if let Some(previous) = previous {
            previous.close();
        }
        let service = Path::new(&paths.host)
            .parent()
            .ok_or("service_root_missing")?;
        let root = service.parent().ok_or("resource_root_missing")?;
        let config: Value = std::fs::read_to_string(&paths.player_config)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or(json!({}));
        let mut exe = root.join("player/lumora-player.exe");
        if cfg!(debug_assertions) && !exe.is_file() {
            exe = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .unwrap()
                .join("staging/player-runtime/player/lumora-player.exe");
        }
        if let Some(path) = config["lumoraPlayerPath"].as_str() {
            exe = path.into();
        }
        if cfg!(debug_assertions) {
            if let Some(path) = std::env::var_os("LUMORA_PLAYER_EXE") {
                exe = path.into();
            }
        }
        let runtime = Path::new(&paths.player_config)
            .parent()
            .ok_or("player_config_root_missing")?
            .join("player-sessions")
            .join(request["request_id"].as_str().ok_or("request_id_missing")?);
        std::fs::create_dir_all(&runtime).map_err(|_| "player_runtime_create_failed")?;
        let request_path = runtime.join("request.json");
        std::fs::write(&request_path, request.to_string())
            .map_err(|_| "player_request_write_failed")?;
        let helper = root.join("player-p1/host/tauri-window/interactive-engine.py");
        let dll = root.join("player-p0/deps/mpv-dev/libmpv-2.dll");
        if !exe.is_file() || !helper.is_file() || !dll.is_file() {
            return Err(
                "Lumora Player runtime missing; build/configure the integration player executable"
                    .into(),
            );
        }
        let job = child_job::ChildJob::new()?;
        let mut cmd = Command::new(exe);
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .env("LUMORA_PLAYER_INTEGRATION", "1")
            .env("LUMORA_P1_INTERACTIVE", "1")
            .env("LUMORA_P1_NODE", &paths.node_bin)
            .env("LUMORA_DB_PATH", &paths.db_path)
            .env("LUMORA_MIGRATIONS_DIR", &paths.migrations_dir)
            .env("LUMORA_P1_BRIDGE_REQUEST", &request_path)
            .env("LUMORA_P1_OPEN_RESULT", runtime.join("session.json"))
            .env(
                "LUMORA_P1_BRIDGE_HOST",
                service.join("lumora_player_bridge.mjs"),
            )
            .env("LUMORA_P1_HELPER", helper)
            .env("LUMORA_LIBMPV_DLL", dll)
            .env("LUMORA_P1_TAURI_RESULT", runtime.join("engine-result.json"))
            .env("LUMORA_P1_FRONTEND_RESULT", runtime.join("frontend.json"))
            .env("LUMORA_P1_WEBVIEW_DATA", runtime.join("webview"))
            .env("LUMORA_P1_SETUP_LOG", runtime.join("host.log"));
        let bundled_python = root.join("runtime/python/python.exe");
        if bundled_python.is_file() {
            cmd.env("LUMORA_P1_PYTHON", bundled_python);
        }
        if let Some(python) = config["pythonPath"].as_str() {
            cmd.env("LUMORA_P1_PYTHON", python);
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let mut child = cmd.spawn().map_err(|_| "player_spawn_failed")?;
        if let Err(e) = job.assign(&child) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(e);
        }
        let input = child.stdin.take();
        let stdout = child.stdout.take().ok_or("player_stdout_missing")?;
        let p = Arc::new(Process {
            _job: job,
            child: Mutex::new(child),
            input: Mutex::new(input),
            snapshot: Mutex::new(
                json!({"schemaVersion":1,"state":"opening","context":request["context"],"engine":{}}),
            ),
            pending: Mutex::new(HashMap::new()),
            gateway,
            url,
        });
        let reader = p.clone();
        let (ready_tx, ready_rx) = mpsc::sync_channel(1);
        std::thread::spawn(move || {
            let mut ready = Some(ready_tx);
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if line.len() > 65536 {
                    continue;
                }
                let envelope: Value = match serde_json::from_str(&line) {
                    Ok(v) => v,
                    Err(_) => continue,
                };
                if envelope["schemaVersion"] != 1 {
                    continue;
                }
                let m = &envelope["message"];
                if ["state", "response", "fatal"].contains(&m["kind"].as_str().unwrap_or(""))
                    && m["result"].is_object()
                {
                    let snapshot = m["result"].clone();
                    *reader.snapshot.lock().unwrap() = snapshot.clone();
                    if generation.load(Ordering::SeqCst) == epoch {
                        let _ = app.emit("lumora-playback", &snapshot);
                    }
                    if snapshot["history_saved"] == true || snapshot["state"] == "error" {
                        if let Some(tx) = ready.take() {
                            let _ = tx.send(if snapshot["state"] == "error" {
                                Err("player_open_failed".to_string())
                            } else {
                                Ok(snapshot)
                            });
                        }
                    }
                }
                if m["kind"] == "response" {
                    if let Some(id) = m["request_id"].as_str() {
                        if let Some(tx) = reader.pending.lock().unwrap().remove(id) {
                            let _ = tx.send(if m["ok"] == true {
                                Ok(m["result"].clone())
                            } else {
                                Err("player_control_rejected".into())
                            });
                        }
                    }
                }
            }
            let mut snapshot = reader.snapshot.lock().unwrap();
            if !["stopped", "ended", "error"].contains(&snapshot["state"].as_str().unwrap_or("")) {
                snapshot["state"] = json!("error");
                snapshot["error"] = json!({"code":"PLAYER_DISCONNECTED","retryable":true});
            }
            snapshot["engine"] = json!({});
            if generation.load(Ordering::SeqCst) == epoch {
                let _ = app.emit("lumora-playback", &*snapshot);
            }
            drop(snapshot);
            if let Some(tx) = ready.take() {
                let _ = tx.send(Err("player_exited_before_playback".into()));
            }
            for (_, tx) in reader.pending.lock().unwrap().drain() {
                let _ = tx.send(Err("player_disconnected".into()));
            }
            if let Some(url) = &reader.url {
                reader.gateway.stop(url);
            }
        });
        *self.current.lock().unwrap() = Some(p.clone());
        let deadline = Instant::now() + Duration::from_secs(25);
        let readiness = loop {
            if self.closing.load(Ordering::SeqCst) {
                break Ok(Err("application_closing".into()));
            }
            if self.accepted.load(Ordering::SeqCst) != ticket {
                break Ok(Err("superseded_open_request".into()));
            }
            match ready_rx.recv_timeout(Duration::from_millis(100)) {
                Err(mpsc::RecvTimeoutError::Timeout) if Instant::now() < deadline => continue,
                result => break result,
            }
        };
        match readiness {
            Ok(Ok(state)) if self.accepted.load(Ordering::SeqCst) == ticket => Ok(
                json!({"ok":true,"backend":"lumora-player","historySaved":true,"playback":state}),
            ),
            other => {
                p.close();
                *self.current.lock().unwrap() = None;
                Err(match other {
                    Ok(Err(e)) => e,
                    _ => "player_start_timeout".into(),
                })
            }
        }
    }
}
pub async fn open(
    manager: Arc<PlayerManager>,
    app: AppHandle,
    paths: BridgePaths,
    gateway: WebDavGatewayManager,
    work_id: Option<Value>,
    episode_id: Option<Value>,
    media_file_id: Option<Value>,
) -> Result<Value, AppErrorPayload> {
    manager.inflight.fetch_add(1, Ordering::SeqCst);
    let _operation = OpenOperation(manager.clone());
    if manager.closing.load(Ordering::SeqCst) {
        return Err(failed("application_closing"));
    }
    let ticket = manager.requests.fetch_add(1, Ordering::SeqCst) + 1;
    let data=dispatch(owned_paths(&paths),json!({"cmd":"play_resolve","args":{"workId":work_id,"episodeId":episode_id,"mediaFileId":media_file_id}}).to_string()).await?;
    if manager.closing.load(Ordering::SeqCst) {
        return Err(failed("application_closing"));
    }
    manager.accepted.fetch_max(ticket, Ordering::SeqCst);
    let mut location = data["location"].clone();
    let mut url = None;
    if location["type"] == "webdav" {
        let gw = gateway.clone();
        let node = paths.node_bin.clone();
        let script = paths.gateway_script.clone();
        let config = data["gateway"].clone();
        let address = tauri::async_runtime::spawn_blocking(move || {
            gw.start(Path::new(&node), Path::new(&script), &config)
        })
        .await
        .map_err(|_| failed("gateway_worker_failed"))?
        .map_err(failed)?;
        location["uri"] = json!(address);
        url = Some(address);
    }
    if manager.closing.load(Ordering::SeqCst) {
        if let Some(url) = &url {
            gateway.stop(url);
        }
        return Err(failed("application_closing"));
    }
    let request = json!({"schemaVersion":1,"request_id":data["eventId"],"context":data["context"],"location":location,"startPolicy":"from-start"});
    let cleanup = gateway.clone();
    let cleanup_url = url.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        manager.launch(app, paths, gateway, request, url, ticket)
    })
    .await
    .unwrap_or_else(|_| Err("player_worker_failed".into()));
    if result.is_err() {
        if let Some(url) = cleanup_url {
            cleanup.stop(&url);
        }
    }
    result.map_err(failed)
}
