//! App-owned timer. One one-shot host per tick; no system scheduled task or permanent Node.
use std::io::Read;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::process::{Child, Command, Stdio};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};
use std::time::Duration;
use tauri::Emitter;

#[derive(Default, Clone)]
pub struct ScanScheduler {
    stopped: Arc<AtomicBool>,
    child: Arc<Mutex<Option<Child>>>,
}
impl ScanScheduler {
    pub fn start(
        &self,
        app: tauri::AppHandle,
        node: String,
        flags: String,
        host: String,
        db: String,
        migrations: String,
    ) {
        let scheduler = self.clone();
        std::thread::spawn(move || {
            while !scheduler.stopped.load(Ordering::SeqCst) {
                // Poll persisted plans every 30s. No burst of missed runs after restart.
                for _ in 0..30 {
                    if scheduler.stopped.load(Ordering::SeqCst) {
                        return;
                    }
                    std::thread::sleep(Duration::from_secs(1));
                }
                let mut cmd = Command::new(&node);
                #[cfg(windows)]
                cmd.creation_flags(0x08000000);
                cmd.args(flags.split_whitespace())
                    .arg(&host)
                    .arg(r#"{"cmd":"scan_schedule_tick","args":{}}"#)
                    .env("LUMORA_DB_PATH", &db)
                    .env("LUMORA_MIGRATIONS_DIR", &migrations)
                    .stdout(Stdio::piped())
                    .stderr(Stdio::null())
                    .stdin(Stdio::null());
                let stdout = {
                    let mut slot = scheduler.child.lock().unwrap();
                    if scheduler.stopped.load(Ordering::SeqCst) {
                        return;
                    }
                    match cmd.spawn() {
                        Ok(mut child) => {
                            let out = child.stdout.take();
                            *slot = Some(child);
                            out
                        }
                        Err(_) => {
                            log::warn!("扫描调度宿主启动失败");
                            continue;
                        }
                    }
                };
                let mut text = String::new();
                if let Some(mut out) = stdout {
                    let _ = out.read_to_string(&mut text);
                }
                if let Some(mut child) = scheduler.child.lock().unwrap().take() {
                    let _ = child.wait();
                }
                if scheduler.stopped.load(Ordering::SeqCst) {
                    return;
                }
                match serde_json::from_str::<serde_json::Value>(&text) {
                    Ok(value) if value.get("ok").and_then(|v| v.as_bool()) == Some(true) => {
                        let data = &value["data"];
                        if data.get("idle").and_then(|v| v.as_bool()) != Some(true) {
                            let _ = app.emit("media-scan-completed", data);
                        }
                    }
                    _ => {
                        log::warn!("扫描调度未完成，将在下一次检查时重试");
                    }
                }
            }
        });
    }
    pub fn shutdown(&self) {
        self.stopped.store(true, Ordering::SeqCst);
        if let Some(mut child) = self.child.lock().unwrap().take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}
