use super::{
    model::{clamp_position, resolve_mode, Area, Point},
    Core,
};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const COMPANION: &str = "jarvis-companion";

pub fn create(app: &AppHandle) -> Result<(), String> {
    WebviewWindowBuilder::new(
        app,
        "jarvis-assistant",
        WebviewUrl::App("jarvis/index.html".into()),
    )
    .title("Lumora Jarvis · Stage 2")
    .inner_size(1380., 860.)
    .min_inner_size(740., 580.)
    .visible(true)
    .build()
    .map_err(|_| "assistant_window_create_failed")?;
    match WebviewWindowBuilder::new(
        app,
        COMPANION,
        WebviewUrl::App("jarvis/companion.html".into()),
    )
    .title("Jarvis Companion")
    .inner_size(200., 240.)
    .decorations(false)
    .transparent(true)
    .background_color(tauri::window::Color(0, 0, 0, 0))
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false)
    .resizable(false)
    .visible(false)
    .build()
    {
        Ok(w) => {
            w.set_ignore_cursor_events(false)
                .map_err(|_| "cursor_policy_failed")?;
        }
        Err(e) => log::warn!("Jarvis companion window creation failed: {}", e),
    }
    Ok(())
}
pub fn open_assistant(app: &AppHandle) -> Result<(), String> {
    let w = app
        .get_webview_window("jarvis-assistant")
        .ok_or("assistant_unavailable")?;
    w.show().map_err(|_| "window_show_failed")?;
    w.unminimize().map_err(|_| "window_show_failed")?;
    w.set_focus().map_err(|_| "window_focus_failed".into())
}
pub fn mode(app: &AppHandle, requested: &str) -> Result<(), String> {
    let core = app.state::<Core>();
    let _transition = core.transition.lock().map_err(|_| "transition_busy")?;
    let (old_snapshot, target, pinned, position) = {
        let c = core.state.lock().map_err(|_| "core_busy")?;
        (
            c.snapshot.clone(),
            resolve_mode(
                requested,
                &c.snapshot.companion.display_mode,
                &c.snapshot.companion.last_display_mode,
            )?,
            c.snapshot.companion.pinned,
            c.snapshot.companion.position,
        )
    };
    let floating = app.get_webview_window(COMPANION);
    if target == "floating" {
        let w = floating.as_ref().ok_or("floating_window_unavailable")?;
        w.set_always_on_top(pinned).map_err(|_| "topmost_failed")?;
        let areas = w
            .available_monitors()
            .map_err(|_| "monitor_query_failed")?
            .iter()
            .map(|m| Area {
                x: m.work_area().position.x,
                y: m.work_area().position.y,
                width: m.work_area().size.width,
                height: m.work_area().size.height,
            })
            .collect::<Vec<_>>();
        let size = w.outer_size().map_err(|_| "window_size_failed")?;
        let p = clamp_position(
            position.unwrap_or(Point { x: 40, y: 80 }),
            &areas,
            size.width,
            size.height,
        );
        w.set_position(tauri::PhysicalPosition::new(p.x, p.y))
            .map_err(|_| "position_failed")?;
        w.show().map_err(|_| "window_show_failed")?;
    } else if target == "embedded" {
        let main = app.get_webview_window("main").ok_or("main_unavailable")?;
        main.show().map_err(|_| "window_show_failed")?;
        if let Some(w) = &floating {
            w.hide().map_err(|_| "window_hide_failed")?;
        }
    } else {
        let main_visible = app
            .get_webview_window("main")
            .is_some_and(|w| w.is_visible().unwrap_or(false));
        let assistant_visible = app
            .get_webview_window("jarvis-assistant")
            .is_some_and(|w| w.is_visible().unwrap_or(false));
        if !main_visible && !assistant_visible {
            open_assistant(app)?;
        }
        if let Some(w) = &floating {
            w.hide().map_err(|_| "window_hide_failed")?;
        }
    }
    let save_result = super::mutate(app, |s| {
        if target != "hidden" {
            s.companion.last_display_mode = target.clone();
        }
        s.companion.display_mode = target;
        Ok(())
    });
    if let Err(error) = save_result {
        if let Some(w) = floating.as_ref() {
            match old_snapshot.companion.display_mode.as_str() {
                "floating" => {
                    let _ = w.show();
                }
                _ => {
                    let _ = w.hide();
                }
            }
        }
        if old_snapshot.companion.display_mode == "embedded" {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
            }
        }
        return Err(error);
    }
    Ok(())
}
pub fn event(window: &tauri::Window, event: &tauri::WindowEvent) {
    let app = window.app_handle();
    match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
            if window.label() == COMPANION {
                api.prevent_close();
                let a = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = mode(&a, "hidden");
                });
            } else if window.label() == "jarvis-assistant" {
                api.prevent_close();
                let hidden = app
                    .state::<Core>()
                    .state
                    .lock()
                    .map(|c| c.snapshot.companion.display_mode == "hidden")
                    .unwrap_or(false);
                if hidden {
                    let Some(main) = app.get_webview_window("main") else {
                        return;
                    };
                    if !main.is_visible().unwrap_or(false) && main.show().is_err() {
                        return;
                    }
                }
                let _ = window.hide();
            } else if window.label() == "main" {
                api.prevent_close();
                let a = app.clone();
                tauri::async_runtime::spawn(async move {
                    let background = a
                        .state::<Core>()
                        .state
                        .lock()
                        .map(|c| c.snapshot.settings.background_companion)
                        .unwrap_or(false);
                    if background {
                        if mode(&a, "floating").is_ok() {
                            if let Some(w) = a.get_webview_window("main") {
                                let _ = w.hide();
                            }
                        }
                    } else {
                        super::shutdown(&a);
                        a.exit(0);
                    }
                });
            }
        }
        tauri::WindowEvent::Moved(p) if window.label() == COMPANION => {
            let core = app.state::<Core>();
            if let Ok(mut c) = core.state.lock() {
                let previous = c.snapshot.companion.position;
                c.snapshot.companion.position = Some(Point { x: p.x, y: p.y });
                let snapshot = c.snapshot.clone();
                if super::store::save_snapshot(&mut c.db, &snapshot).is_err() {
                    c.snapshot.companion.position = previous;
                    log::error!("Jarvis Companion position persistence failed");
                }
            }
        }
        _ => {}
    }
}
