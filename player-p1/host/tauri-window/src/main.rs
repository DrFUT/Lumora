#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::{Child, ChildStdin, Command, Stdio};
use std::io::{BufRead, BufReader, Write};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WindowBuilder, WebviewBuilder, Window, PhysicalPosition, PhysicalSize};
mod video_surface;
mod interactive;
mod integration;
mod child_job;

struct ChildState(Mutex<Vec<Child>>);
struct LaunchState(Mutex<bool>);
#[derive(Clone)]
struct BridgeState(Arc<Mutex<Option<ChildStdin>>>);

fn setup_log(line: &str) {
    if let Some(path) = std::env::var_os("LUMORA_P1_SETUP_LOG") {
        use std::io::Write;
        if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "{} [{}] {line}", chrono_like_timestamp(), std::thread::current().name().unwrap_or("unnamed"));
        }
    }
}

fn chrono_like_timestamp() -> String {
    // SystemTime is logged as a platform timestamp without a new dependency.
    format!("{:?}", std::time::SystemTime::now())
}

#[tauri::command]
fn window_handle(window: Window) -> Result<u64, String> {
    setup_log("frontend IPC window_handle received");
    #[cfg(windows)]
    { return window.hwnd().map(|handle| handle.0 as u64).map_err(|e| e.to_string()); }
    #[cfg(not(windows))]
    { let _ = window; Err("P1 window harness is Windows-only".into()) }
}

#[tauri::command]
async fn p1_query_evidence(schema_version: u32, request_id: String, action: String) -> Result<String, String> {
    if schema_version != 1 || action != "queryEvidence" || request_id.len() != 36 || !request_id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        setup_log("frontend IPC rejected version/action/request_id");
        return Err("unsupported_request".into());
    }
    setup_log(&format!("frontend IPC query received request_id={request_id}"));
    tauri::async_runtime::spawn_blocking(move || {
        let node = std::env::var("LUMORA_P1_NODE").unwrap_or_else(|_| "node".into());
        let worker = std::env::var("LUMORA_P1_QUERY_WORKER").map_err(|_| "query_worker_missing")?;
        let output = Command::new(node).arg(worker).env("LUMORA_P1_IPC_REQUEST_ID", &request_id)
            .output().map_err(|_| "query_worker_spawn_failed")?;
        if !output.status.success() { return Err("query_worker_failed".to_string()); }
        let text = String::from_utf8(output.stdout).map_err(|_| "query_worker_invalid_json")?;
        setup_log(&format!("frontend IPC query completed request_id={request_id}"));
        Ok(text)
    }).await.map_err(|_| "query_worker_join_failed")?
}

#[tauri::command]
fn p1_frontend_result(result: String) -> Result<(), String> {
    if result.len() > 65536 { return Err("result_too_large".into()); }
    let path = std::env::var("LUMORA_P1_FRONTEND_RESULT").map_err(|_| "result_path_missing")?;
    std::fs::write(path, result).map_err(|_| "result_write_failed")?;
    setup_log("frontend IPC result durably saved");
    Ok(())
}

#[tauri::command]
async fn p1_open_playback(window: Window, schema_version: u32, request_id: String) -> Result<String, String> {
    if schema_version != 1 || request_id.len() != 36 || !request_id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') { return Err("unsupported_request".into()); }
    let handle = window.app_handle().clone();
    if std::env::var("LUMORA_P1_INTERACTIVE").as_deref()==Ok("1") {
        return tauri::async_runtime::spawn_blocking(move||interactive::open(handle,window,request_id)).await.map_err(|_|"launch_worker_failed")?;
    }
    {
        let launch_state = handle.state::<LaunchState>();
        let mut launched = launch_state.0.lock().map_err(|_| "launch_lock_failed")?;
        if *launched { return Err("playback_already_opened".into()); }
        *launched = true;
    }
    setup_log(&format!("frontend IPC open_playback request_id={request_id}"));
    tauri::async_runtime::spawn_blocking(move || launch_children(handle, window, request_id))
        .await.map_err(|_| "launch_worker_failed")?
}

#[tauri::command]
fn p1_integrated()->bool{integration::enabled()}

#[tauri::command]
fn p1_mode()->bool{std::env::var("LUMORA_P1_INTERACTIVE").as_deref()==Ok("1")}

#[tauri::command]
fn p1_session()->Result<serde_json::Value,String>{
    let path=std::env::var("LUMORA_P1_OPEN_RESULT").map_err(|_|"session_file_missing")?;
    let text=std::fs::read_to_string(path).map_err(|_|"session_not_ready")?;
    serde_json::from_str(&text).map_err(|_|"session_invalid".into())
}

#[tauri::command]
async fn p1_control(window:Window,command:serde_json::Value)->Result<serde_json::Value,String>{
    let handle=window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move||interactive::control(handle,command)).await.map_err(|_|"control_worker_failed")?
}

#[tauri::command]
fn p1_fullscreen(window:Window,enabled:bool)->Result<bool,String>{window.set_fullscreen(enabled).map_err(|_|"fullscreen_failed")?;Ok(enabled)}

#[tauri::command]
fn p1_close(window:Window)->Result<(),String>{window.close().map_err(|_|"close_failed".into())}

fn create_window_and_children(handle: AppHandle) {
    setup_log("ready creating window");
    let data_dir = std::env::var_os("LUMORA_P1_WEBVIEW_DATA")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("lumora-player-p1-webview"));
    setup_log("ready before native WindowBuilder::build");
    let window = match WindowBuilder::new(&handle, "player")
        .title(if integration::enabled(){"Lumora Player"}else{"Lumora Player P1"})
        .inner_size(1280.0, 720.0)
        .resizable(true)
        .min_inner_size(800.0,480.0)
        .build() {
        Ok(window) => window,
        Err(error) => { setup_log(&format!("window build error: {error}")); handle.exit(2); return; }
    };
    setup_log(&format!("window built hwnd={:?}", window.hwnd().ok().map(|h| h.0)));
    if let Err(error)=video_surface::create(&window) {setup_log(&error);handle.exit(2);return;}
    let builder=WebviewBuilder::new("controls",WebviewUrl::App("index.html".into())).data_directory(data_dir);
    if let Err(error)=window.add_child(builder,PhysicalPosition::new(0,480),PhysicalSize::new(1280,240)) {setup_log(&format!("control webview create failed: {error}"));handle.exit(2);return;}
    if let Err(error)=video_surface::layout(&window){setup_log(&error);handle.exit(2);return;}
    let resized=window.clone();
    window.on_window_event(move |event| {
        if matches!(event,tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged{..}) {
            if let Err(error)=video_surface::layout(&resized){
                setup_log(&error);video_surface::failed(&resized,error);
                interactive::fail(resized.app_handle(),"VIDEO_SURFACE_FAILED");
            }
        }
        if matches!(event,tauri::WindowEvent::Destroyed){
            video_surface::destroyed(&resized);
            let handle=resized.app_handle().clone();std::thread::spawn(move||interactive::shutdown(&handle));
        }
    });
}

fn launch_children(handle: AppHandle, window: Window, request_id: String) -> Result<String, String> {
    #[cfg(windows)]
    if let (Ok(media), Ok(helper)) = (std::env::var("LUMORA_P1_MEDIA"), std::env::var("LUMORA_P1_HELPER")) {
        setup_log("helper requested (media/path withheld)");
        let host_hwnd = match window.hwnd() {
            Ok(hwnd) => hwnd.0 as u64,
            Err(error) => { setup_log(&format!("window hwnd error: {error}")); return Err("hwnd_unavailable".into()); }
        };
        let hwnd=video_surface::hwnd(&window)?;
        let python = std::env::var("LUMORA_P1_PYTHON").unwrap_or_else(|_| "python".into());
        if let Ok(bridge) = std::env::var("LUMORA_P1_BRIDGE_HOST") {
            let node = std::env::var("LUMORA_P1_NODE").unwrap_or_else(|_| "node".into());
            match Command::new(node).arg(bridge).env("LUMORA_P1_OPEN_REQUEST_ID", &request_id).stdin(Stdio::piped()).stdout(Stdio::null()).spawn() {
                Ok(mut child) => {
                    setup_log(&format!("bridge spawned pid={}", child.id()));
                    let bridge_input = child.stdin.take();
                    if let Ok(mut slot) = handle.state::<ChildState>().0.lock() { slot.push(child); }
                    if let Ok(mut slot) = handle.state::<BridgeState>().0.lock() { *slot = bridge_input; }
                }
                Err(error) => { setup_log(&format!("bridge spawn failed: {error}")); return Err("bridge_spawn_failed".into()); }
            }
        }
        setup_log("spawning libmpv helper");
        match Command::new(python).arg(helper).arg("--parent-hwnd").arg(hwnd.to_string()).arg("--host-hwnd").arg(host_hwnd.to_string()).arg("--media").arg(media).stdout(Stdio::piped()).spawn() {
            Ok(mut child) => {
                setup_log(&format!("helper spawned pid={}", child.id()));
                if let Some(stdout) = child.stdout.take() {
                    let bridge_state = handle.state::<BridgeState>().inner().clone();
                    std::thread::spawn(move || {
                        for line in BufReader::new(stdout).lines() {
                            if let Ok(line) = line {
                                if line.len() <= 65536 && line.starts_with("{\"type\":") {
                                    if let Ok(mut slot) = bridge_state.0.lock() {
                                        if let Some(input) = slot.as_mut() { let _ = writeln!(input, "{line}"); let _ = input.flush(); }
                                    }
                                }
                            }
                        }
                        if let Ok(mut slot) = bridge_state.0.lock() { let _ = slot.take(); }
                        setup_log("libmpv helper stdout closed; bridge stdin released");
                    });
                }
                if let Ok(mut slot) = handle.state::<ChildState>().0.lock() { slot.push(child); }
            }
            Err(error) => setup_log(&format!("helper spawn error: {error}")),
        }
    }
    setup_log("frontend playback launch complete");
    Ok(request_id)
}

fn main() {
    std::panic::set_hook(Box::new(|panic| {
        setup_log(&format!("panic: {panic}"));
    }));
    tauri::Builder::default()
        .manage(ChildState(Mutex::new(Vec::new())))
        .manage(LaunchState(Mutex::new(false)))
        .manage(BridgeState(Arc::new(Mutex::new(None))))
        .manage(video_surface::VideoSurface::default())
        .manage(interactive::InteractiveState::default())
        .invoke_handler(tauri::generate_handler![window_handle, p1_open_playback, p1_query_evidence, p1_frontend_result, p1_mode,p1_integrated,p1_session,p1_control,p1_fullscreen,p1_close])
        .setup(|app| {
            setup_log("setup begin");
            integration::start(app.handle().clone());
            setup_log("setup complete; waiting for event loop Ready");
            // The auto-exit knob is only for repeatable P1 evidence runs. It
            // leaves normal interactive harness runs untouched.
            if let Ok(seconds) = std::env::var("LUMORA_P1_AUTO_EXIT_SECONDS") {
                if let Ok(seconds) = seconds.parse::<u64>() {
                    let handle = app.handle().clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_secs(seconds));
                        handle.exit(0);
                    });
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("P1 Tauri harness build failed")
        .run(|app, event| {
            if let RunEvent::Ready = event {
                create_window_and_children(app.clone());
            }
            if let RunEvent::Exit = event {
                setup_log("run Exit received");
                interactive::shutdown(app);
                if let Ok(mut children) = app.state::<ChildState>().0.lock().map_err(|_| ()) {
                    for mut child in children.drain(..).rev() {
                        let pid = child.id();
                        // WM_CLOSE can arrive while the helper is writing its
                        // final result. Give it and the bridge time to close
                        // stdout/commit before a bounded forced termination.
                        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
                        while child.try_wait().ok().flatten().is_none() && std::time::Instant::now() < deadline {
                            std::thread::sleep(std::time::Duration::from_millis(20));
                        }
                        let forced = child.try_wait().ok().flatten().is_none();
                        if forced { let _ = child.kill(); }
                        setup_log(&format!("child pid={pid} forced={forced} wait={:?}", child.wait()));
                    }
                }
            }
        });
}
