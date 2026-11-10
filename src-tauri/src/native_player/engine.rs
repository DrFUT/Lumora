//! Thin libmpv adapter. Owned exclusively by the playback service actor.
use serde_json::{Value, json};
use std::{
    ffi::{CStr, CString, c_char, c_int, c_void},
    path::Path,
};
pub fn command_parts(action: &str, args: &Value) -> Result<Vec<String>, String> {
    let obj = args.as_object().ok_or("invalid_arguments")?;
    let numeric = |key: &str, min: f64, max: f64| -> Result<String, String> {
        if obj.len() != 1 {
            return Err("invalid_arguments".into());
        }
        let n = args[key]
            .as_f64()
            .filter(|n| n.is_finite() && *n >= min && *n <= max)
            .ok_or("invalid_number")?;
        Ok(n.to_string())
    };
    let parts = match action {
        "play" | "pause" if obj.is_empty() => vec![
            "set".into(),
            "pause".into(),
            if action == "play" { "no" } else { "yes" }.into(),
        ],
        "stop" if obj.is_empty() => vec!["stop".into()],
        "seek" => vec![
            "seek".into(),
            numeric("position_sec", 0., f64::MAX)?,
            "absolute+exact".into(),
        ],
        "setVolume" => vec!["set".into(), "volume".into(), numeric("volume", 0., 100.)?],
        "setSpeed" => vec!["set".into(), "speed".into(), numeric("speed", 0.01, 100.)?],
        "selectTrack" if obj.len() == 2 => {
            let key = match args["track_type"].as_str() {
                Some("audio") => "aid",
                Some("sub") => "sid",
                _ => return Err("invalid_track_type".into()),
            };
            let id = if key == "sid" && args["track_id"].is_null() {
                "no".into()
            } else {
                args["track_id"]
                    .as_u64()
                    .filter(|id| *id > 0)
                    .ok_or("invalid_track_id")?
                    .to_string()
            };
            vec!["set".into(), key.into(), id]
        }
        "queryState"
            if obj.is_empty() || (obj.len() == 1 && args["include_runtime_stats"] == true) =>
        {
            vec![]
        }
        "queryTracks" | "queryCapabilities" if obj.is_empty() => vec![],
        _ => return Err("unsupported_command_or_arguments".into()),
    };
    Ok(parts)
}
type Handle = *mut c_void;
#[link(name = "kernel32")]
unsafe extern "system" {
    fn LoadLibraryExW(path: *const u16, file: Handle, flags: u32) -> Handle;
    fn GetProcAddress(module: Handle, name: *const c_char) -> *mut c_void;
    fn FreeLibrary(module: Handle) -> i32;
}
#[repr(C)]
struct Event {
    id: c_int,
    error: c_int,
    reply: u64,
    data: *mut c_void,
}
#[repr(C)]
struct EndFile {
    reason: c_int,
    error: c_int,
}
#[repr(C)]
struct LogMessage {
    prefix: *const c_char,
    level: *const c_char,
    text: *const c_char,
    log_level: c_int,
}
struct Api {
    module: Handle,
    create: unsafe extern "C" fn() -> Handle,
    initialize: unsafe extern "C" fn(Handle) -> c_int,
    destroy: unsafe extern "C" fn(Handle),
    option: unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int,
    command: unsafe extern "C" fn(Handle, *const *const c_char) -> c_int,
    property: unsafe extern "C" fn(Handle, *const c_char) -> *mut c_char,
    free: unsafe extern "C" fn(*mut c_void),
    wait: unsafe extern "C" fn(Handle, f64) -> *const Event,
    logs: unsafe extern "C" fn(Handle, *const c_char) -> c_int,
}
impl Drop for Api {
    fn drop(&mut self) {
        unsafe {
            FreeLibrary(self.module);
        }
    }
}
impl Api {
    fn load(path: &Path) -> Result<Self, String> {
        use std::os::windows::ffi::OsStrExt;
        let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        let module = unsafe { LoadLibraryExW(wide.as_ptr(), std::ptr::null_mut(), 0x100 | 0x1000) };
        if module.is_null() {
            return Err(format!(
                "libmpv_load_failed:{}",
                std::io::Error::last_os_error()
            ));
        }
        unsafe fn sym<T>(module: Handle, name: &[u8]) -> Result<T, String> {
            let p = unsafe { GetProcAddress(module, name.as_ptr().cast()) };
            if p.is_null() {
                return Err("libmpv_symbol_missing".into());
            }
            Ok(unsafe { std::mem::transmute_copy(&p) })
        }
        let result = (|| unsafe {
            Ok(Self {
                module,
                create: sym(module, b"mpv_create\0")?,
                initialize: sym(module, b"mpv_initialize\0")?,
                destroy: sym(module, b"mpv_terminate_destroy\0")?,
                option: sym(module, b"mpv_set_option_string\0")?,
                command: sym(module, b"mpv_command\0")?,
                property: sym(module, b"mpv_get_property_string\0")?,
                free: sym(module, b"mpv_free\0")?,
                wait: sym(module, b"mpv_wait_event\0")?,
                logs: sym(module, b"mpv_request_log_messages\0")?,
            })
        })();
        if result.is_err() {
            unsafe {
                FreeLibrary(module);
            }
        }
        result
    }
}
pub enum EngineEvent {
    Loaded,
    Restart,
    Ended(i32, i32),
    Log(String),
    Shutdown,
}
pub struct Mpv {
    ctx: Handle,
    api: Api,
    logs: Vec<String>,
    stream_prev: std::cell::Cell<Option<(std::time::Instant, f64)>>,
}
impl Drop for Mpv {
    fn drop(&mut self) {
        unsafe {
            (self.api.destroy)(self.ctx);
        }
    }
}
impl Mpv {
    pub fn open(dll: &Path, hwnd: u64) -> Result<Self, String> {
        let api = Api::load(dll)?;
        let ctx = unsafe { (api.create)() };
        if ctx.is_null() {
            return Err("mpv_create_failed".into());
        }
        let mpv = Self {
            ctx,
            api,
            logs: vec![],
            stream_prev: std::cell::Cell::new(None),
        };
        for (k, v) in [
            ("vo", "gpu".into()),
            ("gpu-api", "d3d11".into()),
            ("hwdec", "auto-safe".into()),
            ("wid", hwnd.to_string()),
            ("input-default-bindings", "no".into()),
            ("input-vo-keyboard", "no".into()),
            ("audio-client-name", "Lumora".into()),
            ("network-timeout", "5".into()),
            ("demuxer-readahead-secs", "1".into()),
            ("demuxer-max-bytes", "4MiB".into()),
        ] {
            mpv.option(k, &v)?;
        }
        unsafe {
            (mpv.api.logs)(ctx, c"v".as_ptr());
        }
        let rc = unsafe { (mpv.api.initialize)(ctx) };
        if rc < 0 {
            return Err(format!("mpv_initialize_failed:{rc}"));
        }
        Ok(mpv)
    }
    pub fn option(&self, key: &str, value: &str) -> Result<(), String> {
        let k = CString::new(key).map_err(|_| "option_nul")?;
        let v = CString::new(value).map_err(|_| "option_nul")?;
        let rc = unsafe { (self.api.option)(self.ctx, k.as_ptr(), v.as_ptr()) };
        if rc < 0 {
            Err(format!("mpv_option_failed:{key}:{rc}"))
        } else {
            Ok(())
        }
    }
    pub fn command(&self, parts: &[String]) -> Result<(), String> {
        if parts.is_empty() {
            return Ok(());
        }
        let cs: Vec<CString> = parts
            .iter()
            .map(|s| CString::new(s.as_str()))
            .collect::<Result<_, _>>()
            .map_err(|_| "command_nul")?;
        let mut pointers: Vec<*const c_char> = cs.iter().map(|s| s.as_ptr()).collect();
        pointers.push(std::ptr::null());
        let rc = unsafe { (self.api.command)(self.ctx, pointers.as_ptr()) };
        if rc < 0 {
            Err(format!("mpv_command_failed:{rc}"))
        } else {
            Ok(())
        }
    }
    pub fn property(&self, key: &str) -> Option<String> {
        let key = CString::new(key).ok()?;
        let p = unsafe { (self.api.property)(self.ctx, key.as_ptr()) };
        if p.is_null() {
            return None;
        }
        let result = unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned();
        unsafe { (self.api.free)(p.cast()) };
        Some(result)
    }
    pub fn number(&self, key: &str) -> Option<f64> {
        self.property(key)?
            .parse::<f64>()
            .ok()
            .filter(|v| v.is_finite())
    }
    pub fn poll(&mut self) -> Option<EngineEvent> {
        let p = unsafe { (self.api.wait)(self.ctx, 0.0) };
        if p.is_null() {
            return None;
        }
        let ev = unsafe { &*p };
        match ev.id {
            8 => Some(EngineEvent::Loaded),
            21 => Some(EngineEvent::Restart),
            1 => Some(EngineEvent::Shutdown),
            7 if !ev.data.is_null() => {
                let e = unsafe { &*ev.data.cast::<EndFile>() };
                Some(EngineEvent::Ended(e.reason, e.error))
            }
            2 if !ev.data.is_null() => {
                let m = unsafe { &*ev.data.cast::<LogMessage>() };
                if m.text.is_null() {
                    return None;
                }
                let text = unsafe { CStr::from_ptr(m.text) }
                    .to_string_lossy()
                    .trim()
                    .to_owned();
                if [
                    "using hardware decoding",
                    "device name:",
                    "d3d11 swapchain",
                    "swapchain color space",
                ]
                .iter()
                .any(|s| text.to_lowercase().contains(s))
                {
                    self.logs.push(text.clone());
                    if self.logs.len() > 64 {
                        self.logs.remove(0);
                    }
                    Some(EngineEvent::Log(text))
                } else {
                    None
                }
            }
            _ => None,
        }
    }
    pub fn snapshot(&self) -> Value {
        let parsed = |key: &str, fallback: Value| {
            self.property(key)
                .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                .unwrap_or(fallback)
        };
        json!({"pause":self.property("pause").as_deref()==Some("yes"),"position_sec":self.number("time-pos"),"duration_sec":self.number("duration"),"volume":self.number("volume"),"speed":self.number("speed"),"hwdec_current":self.property("hwdec-current"),"current_vo":self.property("current-vo"),"current_ao":self.property("current-ao"),"aid":self.property("aid"),"sid":self.property("sid"),"video_params":parsed("video-params",json!({})),"audio_params":parsed("audio-params",json!({})),"tracks":parsed("track-list",json!([])),"video_codec":self.property("video-codec"),"audio_codec":self.property("audio-codec"),"audio_device":self.property("audio-device"),"decoder_logs":self.logs})
    }
    pub fn stats(&self, local: bool) -> Value {
        let frame = self
            .property("video-frame-info")
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            .unwrap_or(json!({}));
        let from_frame = |names: &[&str]| names.iter().find_map(|n| frame[*n].as_f64());
        let cache = self
            .property("demuxer-cache-state")
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            .unwrap_or(json!({}));
        let now = std::time::Instant::now();
        let pos = self.number("stream-pos");
        let previous = self.stream_prev.get();
        if let Some(p) = pos {
            self.stream_prev.set(Some((now, p)));
        }
        let input_rate = cache["raw-input-rate"]
            .as_f64()
            .filter(|v| *v > 0.)
            .or_else(|| {
                previous
                    .zip(pos)
                    .map(|((t, p), next)| {
                        (next - p) / now.duration_since(t).as_secs_f64().max(0.001)
                    })
                    .filter(|v| *v > 0.)
            });
        let avg = self
            .number("file-size")
            .zip(self.number("duration"))
            .filter(|(_, d)| *d > 0.)
            .map(|(size, d)| size * 8. / 1000. / d);
        json!({"frame_current":self.number("estimated-frame-number").or_else(||from_frame(&["displayed","current"])),"frame_total":self.number("estimated-frame-count").or_else(||from_frame(&["total","decoded"])),"frame_dropped":from_frame(&["dropped","vo-delayed"]),"fps":self.number("estimated-vf-fps").or_else(||self.number("container-fps")),"bitrate_kbps":input_rate.map(|n|n*8./1000.).or(avg),"bitrate_source":if input_rate.is_some(){Some("realtime")}else if avg.is_some(){Some("average")}else{None},"network_kbps":if local{None}else{input_rate.map(|n|n*8./1000.)},"network_source":if local{"local"}else{"network"}})
    }
}
