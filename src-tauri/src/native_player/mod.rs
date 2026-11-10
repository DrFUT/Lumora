pub mod cinema_input;
pub mod engine;
pub mod history;
pub mod metrics;
pub mod queued_window;
pub mod video_surface;
pub mod windows;
pub fn setup_log(message: &str) {
    log::info!("[native-player] {message}");
}
pub fn request_close(app: tauri::AppHandle) {
    use tauri::Manager;
    let manager = app
        .state::<std::sync::Arc<crate::lumora_player::PlayerManager>>()
        .inner()
        .clone();
    let ticket = manager.cancel_pending_open();
    tauri::async_runtime::spawn_blocking(move || {
        manager.close_window(&app, ticket);
    });
}
pub fn window_failed(app: &tauri::AppHandle, error: &str) {
    log::error!("[native-player] window failure: {error}");
    request_close(app.clone());
}
