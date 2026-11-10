//! Production launch/history handoff. The immutable identity comes from the
//! same resolution result as the URI passed to PlayerAdapter::launch.
use crate::{AppErrorPayload, BridgePaths, dispatch};
use serde_json::{Value, json};

pub(crate) fn event_from_resolution(data: &Value) -> Result<Value, AppErrorPayload> {
    let context = data
        .get("context")
        .filter(|v| v.is_object())
        .ok_or_else(|| AppErrorPayload::internal("播放解析缺少媒体身份"))?;
    for key in ["work_id", "work_kind", "media_file_id", "episode_id"] {
        if context.get(key).is_none() {
            return Err(AppErrorPayload::internal("播放解析身份不完整"));
        }
    }
    let event_id = data
        .get("eventId")
        .and_then(Value::as_str)
        .ok_or_else(|| AppErrorPayload::internal("播放解析缺少事件 ID"))?;
    let session_id = data
        .get("sessionId")
        .and_then(Value::as_str)
        .ok_or_else(|| AppErrorPayload::internal("播放解析缺少会话 ID"))?;
    Ok(
        json!({"schemaVersion":1,"event_id":event_id,"session_id":session_id,
        "work_id":context["work_id"],"work_kind":context["work_kind"],
        "media_file_id":context["media_file_id"],"episode_id":context["episode_id"],
        "played_at":null,"time_source":"player_launch"}),
    )
}

pub(crate) fn update_request(event: Value) -> String {
    json!({"cmd":"playback_update","args":{"event":event}}).to_string()
}

/// Only called after Launch::Started. Database failure is reported separately
/// from launch success, and the unchanged event is returned for safe retry.
pub(crate) async fn commit_started(paths: BridgePaths, event: Value) -> Value {
    match dispatch(paths, update_request(event.clone())).await {
        Ok(receipt) => {
            json!({"ok":true,"historySaved":true,"historyEvent":event,"historyReceipt":receipt})
        }
        Err(error) => json!({"ok":true,"historySaved":false,"historyEvent":event,
            "historyError":{"code":error.code,"message":error.message}}),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        path::PathBuf,
        process::Command,
        time::{SystemTime, UNIX_EPOCH},
    };
    // These synchronous tests share Tauri's global async runtime. Exercise
    // process concurrency separately at the SQLite/production IPC boundary.
    static IPC_TEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

    fn root() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .to_path_buf()
    }
    fn node() -> String {
        let out = Command::new("node")
            .args(["-p", "process.execPath"])
            .output()
            .unwrap();
        assert!(out.status.success());
        String::from_utf8(out.stdout).unwrap().trim().into()
    }
    fn worker(mode: &str, path: &std::path::Path, arg: Option<&str>) -> Value {
        let mut cmd = Command::new(node());
        cmd.current_dir(root())
            .args([
                "--experimental-strip-types",
                "tests/playback-history-worker.mjs",
                mode,
            ])
            .arg(path);
        if let Some(arg) = arg {
            cmd.arg(arg);
        }
        let out = cmd.output().unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
        if out.stdout.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&out.stdout).unwrap()
        }
    }
    fn fixture(label: &str) -> (BridgePaths, Value, PathBuf) {
        let dir = root()
            .join(".rc-runtime/playback-history-closure")
            .join(format!(
                "rust-{label}-{}-{}",
                std::process::id(),
                SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
        let f = worker("seed", &dir, None);
        let config = dir.join("player.json");
        // Controlled executable stub, not PotPlayer; only writes received argv.
        std::fs::write(dir.join("selected.mp4"),"require('node:fs').writeFileSync(__filename+'.launch.json',JSON.stringify(process.argv));").unwrap();
        let stub_exe = node();
        std::fs::write(&config, json!({"potplayerPath":stub_exe}).to_string()).unwrap();
        assert_eq!(
            crate::player::load_config(&config)
                .potplayer_path
                .as_deref(),
            Some(stub_exe.as_str()),
            "test executable override must be effective; never fall back to installed players"
        );
        let paths = BridgePaths {
            node_bin: node(),
            node_flags: "--experimental-strip-types".into(),
            host: root().join("service/ipc_host.ts").to_string_lossy().into(),
            db_path: f["dbPath"].as_str().unwrap().into(),
            player_config: config.to_string_lossy().into(),
            migrations_dir: root().join("src-tauri/migrations").to_string_lossy().into(),
            gateway_script: root()
                .join("service/webdav_gateway.mjs")
                .to_string_lossy()
                .into(),
        };
        (paths, f, dir)
    }
    #[test]
    fn production_launch_ipc_preserves_selected_identity_and_replays_receipt() {
        let _guard = IPC_TEST_LOCK.lock().unwrap();
        let (paths, f, dir) = fixture("exact");
        let result = tauri::async_runtime::block_on(crate::launch_playback(
            crate::owned_paths(&paths),
            crate::player::WebDavGatewayManager::default(),
            Some(json!(format!("movie:{}", f["work"]))),
            None,
            Some(f["selected"].clone()),
        ))
        .unwrap();
        assert_eq!(result["historySaved"], true, "{result}");
        let event = &result["historyEvent"];
        assert_eq!(event["media_file_id"], f["selected"]);
        let marker = dir.join("selected.mp4.launch.json");
        for _ in 0..100 {
            if marker.is_file() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(30));
        }
        let argv: Value = serde_json::from_slice(&std::fs::read(marker).unwrap()).unwrap();
        assert!(argv[1].as_str().unwrap().ends_with("selected.mp4"));
        worker(
            "primary",
            std::path::Path::new(&paths.db_path),
            Some(&f["primary"].to_string()),
        );
        let mut original = event.clone();
        original["played_at"] = json!(1700000123);
        // Same ID with changed time must conflict, even though primary changed.
        let conflict = crate::run_host(&paths, &update_request(original)).unwrap_err();
        assert_eq!(conflict.code, "conflict");
        let duplicate = crate::run_host(&paths, &update_request(event.clone())).unwrap();
        assert_eq!(duplicate["status"], "duplicate");
        let db = worker("inspect", std::path::Path::new(&paths.db_path), None);
        assert_eq!(db["history"].as_array().unwrap().len(), 1);
        assert_eq!(db["history"][0]["media_file_id"], f["selected"]);
        assert_eq!(db["history"][0]["started_at"], event["played_at"]);
        assert_eq!(db["state"][0]["play_count"], 1);
    }
    #[test]
    fn production_launch_reports_database_failure_and_retries_unchanged_event() {
        let _guard = IPC_TEST_LOCK.lock().unwrap();
        let (paths, f, _) = fixture("write-failure");
        worker("deny", std::path::Path::new(&paths.db_path), None);
        let result = tauri::async_runtime::block_on(crate::launch_playback(
            crate::owned_paths(&paths),
            crate::player::WebDavGatewayManager::default(),
            Some(json!(format!("movie:{}", f["work"]))),
            None,
            Some(f["selected"].clone()),
        ))
        .unwrap();
        assert_eq!(result["ok"], true);
        assert_eq!(result["historySaved"], false);
        let db = worker("inspect", std::path::Path::new(&paths.db_path), None);
        assert!(db["history"].as_array().unwrap().is_empty());
        assert!(db["receipts"].as_array().unwrap().is_empty());
        worker("allow", std::path::Path::new(&paths.db_path), None);
        let receipt =
            crate::run_host(&paths, &update_request(result["historyEvent"].clone())).unwrap();
        assert_eq!(receipt["status"], "accepted");
    }
    #[test]
    fn production_identity_failure_never_launches_or_writes_a_started_receipt() {
        let _guard = IPC_TEST_LOCK.lock().unwrap();
        let (paths, f, dir) = fixture("launch-failure");
        let result = tauri::async_runtime::block_on(crate::launch_playback(
            crate::owned_paths(&paths),
            crate::player::WebDavGatewayManager::default(),
            Some(json!(format!("movie:{}", f["work"]))),
            None,
            Some(f["foreign"].clone()),
        ));
        assert_eq!(result.unwrap_err().code, "conflict");
        assert!(!dir.join("selected.mp4.launch.json").exists());
        let db = worker("inspect", std::path::Path::new(&paths.db_path), None);
        assert!(db["history"].as_array().unwrap().is_empty());
        assert!(db["receipts"].as_array().unwrap().is_empty());
    }
}
