//! Parent-owned Integration IPC v1. Normal P1 harness is unchanged.
use serde_json::{json, Value};
use std::io::{BufRead, Write};
use tauri::AppHandle;
pub fn enabled() -> bool {
    std::env::var("LUMORA_PLAYER_INTEGRATION").as_deref() == Ok("1")
}
pub fn send(value: &Value) {
    if enabled() {
        let stdout = std::io::stdout();
        let mut out = stdout.lock();
        let _ = writeln!(out, "{}", json!({"schemaVersion":1,"message":value}));
        let _ = out.flush();
    }
}
pub fn start(handle: AppHandle) {
    if !enabled() {
        return;
    }
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines().map_while(Result::ok) {
            if line.len() > 65536 {
                continue;
            }
            let m: Value = match serde_json::from_str(&line) {
                Ok(m) => m,
                Err(_) => continue,
            };
            if m["schemaVersion"] != 1 {
                continue;
            }
            if m["kind"] == "close" {
                break;
            }
            if m["kind"] == "control" {
                let id = m["command"]["request_id"].clone();
                let result = super::interactive::control(handle.clone(), m["command"].clone());
                send(&match result {
                    Ok(result) => {
                        json!({"kind":"response","request_id":id,"ok":true,"result":result})
                    }
                    Err(error) => {
                        json!({"kind":"response","request_id":id,"ok":false,"error":error})
                    }
                });
            }
        }
        super::interactive::shutdown(&handle);
        handle.exit(0);
    });
}
