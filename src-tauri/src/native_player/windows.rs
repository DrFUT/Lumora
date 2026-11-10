//! c01 native host and owned transparent Cinema WebView in Lumora's AppHandle.
use super::{
    cinema_input,
    video_surface::{self, VideoSurface},
};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowBuilder};
pub fn ensure(app: &AppHandle, title: &str) -> Result<(u64, u64), String> {
    // Native child HWNDs must belong to the application's message-pump thread.
    // A spawn_blocking worker cannot own a window used by main-thread WebView2.
    let handle = app.clone();
    let title = title.to_owned();
    let cancelled = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let pending = cancelled.clone();
    let (tx, rx) = std::sync::mpsc::sync_channel(0);
    app.run_on_main_thread(move || {
        super::queued_window::deliver(
            &pending,
            || ensure_on_main(&handle, &title),
            || shutdown(&handle),
            tx,
        );
    })
    .map_err(|e| e.to_string())?;
    match rx.recv_timeout(std::time::Duration::from_secs(15)) {
        Ok(result) => result,
        Err(_) => {
            cancelled.store(true, std::sync::atomic::Ordering::SeqCst);
            Err("native_window_create_timeout".into())
        }
    }
}
fn ensure_on_main(app: &AppHandle, title: &str) -> Result<(u64, u64), String> {
    app.manage(VideoSurface::default());
    let host = match app.get_window("player") {
        Some(host) => host,
        None => {
            let mut builder = WindowBuilder::new(app, "player")
                .title(title)
                .inner_size(1280.0, 720.0)
                .min_inner_size(800.0, 480.0)
                .decorations(false)
                .resizable(true)
                .skip_taskbar(true)
                .visible(false);
            if let Some(main) = app.get_window("main") {
                builder = builder.owner_raw(main.hwnd().map_err(|_| "main_hwnd_missing")?);
            }
            let host = builder.build().map_err(|e| e.to_string())?;
            let events = host.clone();
            host.on_window_event(move |event| match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    super::request_close(events.app_handle().clone());
                }
                tauri::WindowEvent::Resized(_)
                | tauri::WindowEvent::Moved(_)
                | tauri::WindowEvent::ScaleFactorChanged { .. } => {
                    if let Err(error) = video_surface::layout(&events) {
                        video_surface::failed(&events, error.clone());
                        super::window_failed(events.app_handle(), &error);
                    }
                }
                tauri::WindowEvent::Destroyed => {
                    cinema_input::stop();
                    video_surface::destroyed(&events);
                }
                _ => {}
            });
            host
        }
    };
    host.set_title(title).map_err(|e| e.to_string())?;
    *host
        .state::<VideoSurface>()
        .1
        .lock()
        .map_err(|_| "surface_lock_failed")? = None;
    if host
        .state::<VideoSurface>()
        .0
        .load(std::sync::atomic::Ordering::SeqCst)
        == 0
    {
        video_surface::create(&host)?;
    }
    let host_hwnd = host.hwnd().map_err(|_| "host_hwnd_missing")?;
    let overlay = match app.get_webview_window("controls") {
        Some(overlay) => overlay,
        None => {
            let overlay = WebviewWindowBuilder::new(
                app,
                "controls",
                WebviewUrl::App("cinema/index.html".into()),
            )
            .title("Lumora Cinema Controls")
            .transparent(true)
            .background_color(tauri::webview::Color(0, 0, 0, 0))
            .decorations(false)
            .shadow(false)
            .skip_taskbar(true)
            .resizable(false)
            .visible(false)
            .owner_raw(host_hwnd)
            .build()
            .map_err(|e| e.to_string())?;
            let handle = app.clone();
            overlay.on_window_event(move |event| {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    super::request_close(handle.clone());
                }
            });
            overlay
        }
    };
    cinema_input::start(
        app.clone(),
        host_hwnd.0 as isize,
        overlay.hwnd().map_err(|_| "overlay_hwnd_missing")?.0 as isize,
    )?;
    video_surface::layout(&host)?;
    host.unminimize().map_err(|e| e.to_string())?;
    host.show().map_err(|e| e.to_string())?;
    overlay
        .set_ignore_cursor_events(false)
        .map_err(|e| e.to_string())?;
    overlay.show().map_err(|e| e.to_string())?;
    overlay.set_focus().map_err(|e| e.to_string())?;
    cinema_input::visible(true);
    // The retained c01 state machine may still be Hidden from the last session.
    let _ = app.emit_to(
        "controls",
        "cinema-native",
        json!({"kind":"focus","focused":true}),
    );
    let _ = app.emit_to("controls", "cinema-native", json!({"kind":"activity"}));
    Ok((host_hwnd.0 as u64, video_surface::hwnd(&host)?))
}
/// Call after disposal of mpv's current native surface.
pub fn hide(app: &AppHandle) -> Result<(), String> {
    cinema_input::stop();
    if let Some(overlay) = app.get_webview_window("controls") {
        overlay
            .set_ignore_cursor_events(true)
            .map_err(|e| e.to_string())?;
        overlay.hide().map_err(|e| e.to_string())?;
    }
    if let Some(host) = app.get_window("player") {
        host.set_fullscreen(false).map_err(|e| e.to_string())?;
        host.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}
pub fn shutdown(app: &AppHandle) {
    cinema_input::stop();
    if let Some(overlay) = app.get_webview_window("controls") {
        let _ = overlay.destroy();
    }
    if let Some(host) = app.get_window("player") {
        let _ = host.destroy();
    }
}
#[tauri::command]
pub fn cinema_overlay(app: AppHandle, visible: bool) -> Result<bool, String> {
    let overlay = app
        .get_webview_window("controls")
        .ok_or("controls_missing")?;
    let host = app.get_window("player").ok_or("player_window_missing")?;
    if !host.is_visible().map_err(|e| e.to_string())? {
        return Ok(false);
    }
    overlay
        .set_ignore_cursor_events(!visible)
        .map_err(|_| "controls_hit_test_failed")?;
    // State updates must never activate a background player or focus a hidden overlay.
    // ensure() already shows it; transparency/hit testing alone implements hiding.
    if visible {
        let foreground = unsafe { GetForegroundWindow() };
        let root = unsafe { GetAncestor(foreground, 2) };
        let host_raw = host.hwnd().map_err(|_| "host_hwnd_missing")?.0 as isize;
        let overlay_raw = overlay.hwnd().map_err(|_| "overlay_hwnd_missing")?.0 as isize;
        if should_focus_overlay(visible, root, host_raw, overlay_raw) {
            overlay.set_focus().map_err(|_| "controls_focus_failed")?;
        }
    }
    cinema_input::visible(visible);
    Ok(visible)
}
#[tauri::command]
pub fn cinema_window(app: AppHandle, action: String) -> Result<serde_json::Value, String> {
    if action == "debuginput" { return Ok(cinema_input::debug()); }
    let host = app.get_window("player").ok_or("player_window_missing")?;
    match action.as_str() {
        "minimize" => host.minimize().map_err(|e| e.to_string())?,
        "maximize" => host.maximize().map_err(|e| e.to_string())?,
        "restore" => host.unmaximize().map_err(|e| e.to_string())?,
        "drag" => host.start_dragging().map_err(|e| e.to_string())?,
        "query" => {}
        _ => return Err("unsupported_window_action".into()),
    };
    Ok(
        json!({"maximized":host.is_maximized().unwrap_or(false),"fullscreen":host.is_fullscreen().unwrap_or(false)}),
    )
}
#[tauri::command]
pub fn cinema_media(app: AppHandle) -> String {
    app.get_window("player")
        .and_then(|w| w.title().ok())
        .unwrap_or_else(|| "当前影片".into())
}
#[tauri::command]
pub fn p1_fullscreen(app: AppHandle, enabled: bool) -> Result<bool, String> {
    app.get_window("player")
        .ok_or("player_window_missing")?
        .set_fullscreen(enabled)
        .map_err(|e| e.to_string())?;
    Ok(enabled)
}
#[tauri::command]
pub fn p1_close(app: AppHandle) -> Result<(), String> {
    super::request_close(app);
    Ok(())
}

#[link(name = "user32")]
unsafe extern "system" {
    fn GetForegroundWindow() -> isize;
    fn GetAncestor(hwnd: isize, flag: u32) -> isize;
}
fn should_focus_overlay(visible: bool, foreground: isize, host: isize, overlay: isize) -> bool {
    visible && foreground != 0 && (foreground == host || foreground == overlay)
}
#[cfg(test)]
mod focus_tests {
    use super::*;
    #[test]
    fn hidden_or_background_overlay_never_steals_focus() {
        assert!(!should_focus_overlay(false, 11, 11, 12));
        assert!(!should_focus_overlay(true, 99, 11, 12));
        assert!(!should_focus_overlay(true, 0, 11, 12));
        assert!(should_focus_overlay(true, 11, 11, 12));
        assert!(should_focus_overlay(true, 12, 11, 12));
    }
}
