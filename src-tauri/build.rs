fn main() {
  // Embed only the public verification key in BOTH application and independent
  // launcher. TAURI_CONFIG is the CLI's merged overlay (including test configs).
  let mut config: serde_json::Value = serde_json::from_slice(&std::fs::read("tauri.conf.json").expect("Tauri config")).expect("Tauri JSON");
  if let Ok(overlay) = std::env::var("TAURI_CONFIG") {
    let overlay: serde_json::Value = serde_json::from_str(&overlay).expect("TAURI_CONFIG JSON");
    if let Some(key) = overlay.pointer("/plugins/updater/pubkey") { config["plugins"]["updater"]["pubkey"] = key.clone(); }
  }
  println!("cargo:rerun-if-env-changed=TAURI_CONFIG");
  println!("cargo:rustc-env=LUMORA_UPDATER_PUBLIC_KEY={}", config.pointer("/plugins/updater/pubkey").and_then(|v|v.as_str()).expect("Updater public key"));
  // ★ P10 · T2.1 / T2.2 / T2.3 / T2.5：`AppManifest::commands()` 会为每条命令**自动生成**
  //   `allow-<命令名>` 权限（命令名 snake_case → slug 化，如 `channel_list` →
  //   `allow-channel-list`、`collection_items` → `allow-collection-items`）。
  //   没有这一步，`capabilities/default.json` 里写的权限会因不存在而**启动失败**。
  tauri_build::try_build(
    tauri_build::Attributes::new().app_manifest(
      tauri_build::AppManifest::new().commands(&[
        "jarvis_action", "jarvis_chat", "channel_list",
        "channel_data",
        "work_scope",
        "work_hero",
        "work_continue",
        // ★ Lumora 1.0 · `GAP-3`（2026-10-10）—— `work_get`（§4.1 读命令 → 生成 allow-work-get）
        "work_get",
        // ★ Lumora 1.0 · `GAP-2b`（2026-10-10 第 23 轮授权）—— `work_recent`（§4.1 读命令 → 生成 allow-work-recent）
        "work_recent",
        // ★ Lumora 1.0 · `GAP-3b`（2026-10-11 第 25 轮裁定 §B）—— `mediafile_get`
        //   （§4.1 读命令 → 生成 `allow-mediafile-get`；六处之一，缺则 Tauri v2 ACL 直接拒）
        "mediafile_get",
        "collection_get",
        "personal_library",
        "collection_items",
        // ★ T3.3 播放一期（§2.3 ADD-2 / ADD-3）—— 同步生成 allow-* 权限
        "play_launch", "playback_status", "playback_control", "cinema_overlay", "cinema_window", "cinema_media", "p1_fullscreen", "p1_close",
        "player_config_get",
        "player_config_set",
        // ★ T3.3 播放一期 · 阶段 3 —— §4.2 唯一接线的一条写命令 → 生成 allow-playback-update
        "playback_update",
        // ★ 媒体入口第一批 · `S-2`（2026-10-01）—— source / library CRUD 六条
        //   ⚠ 接线**不止三处**：`lib.rs` fn ＋ `invoke_handler` ＋ **本文件（生成 `allow-*` 权限）**
        //     ＋ `capabilities/default.json`（授予权限）＋ `service/ipc_host.ts` 的 `case`。
        //     少任何一处 ⇒ 命令在真机**不可调用**（Tauri v2 ACL 会直接拒）。
        "source_list",
        "source_create",
        "source_update",
        "source_verify",
        "library_list",
        "library_create",
        "library_update",
        // ★ 媒体入口第一批 · `S-3`（2026-10-01）—— `library_scan`（§4.2）
        //   同上：`generate_handler!` 之外还须本文件 ＋ `capabilities/default.json`，缺一则 ACL 拒。
        "library_scan",
        "scan_plan_get", "scan_plan_set",
        // ★ 媒体入口第一批 · `S-4-A`（2026-10-01）—— `media_bridge`（§4.2，契约 v1.5）
        //   同上：五处接线缺一则 Tauri v2 ACL 直接拒（编译仍过，真机不可调用）。
        "media_bridge",
        // ★ Lumora 1.0 · G-A / E-1（2026-10-10）—— `work_match`（§4.2，契约 v1.6）
        //   同上：五处接线（本文件 ／ `lib.rs` fn ／ `invoke_handler` ／ `capabilities/default.json`
        //   ／ `service/ipc_host.ts` 的独立异步出口）缺一则 Tauri v2 ACL 直接拒。
        "work_match",
        "work_metadata_queue", "work_metadata_batch", "tmdb_config_get", "tmdb_config_set", "tmdb_config_test",
        "work_metadata_search", "work_metadata_apply", "work_presentation_refresh", "catalog_browse",
        "window_minimize", "window_toggle_maximize", "window_close", "window_start_dragging",
        "updater_check", "updater_install", "updater_cancel", "updater_progress", "updater_version", "updater_health_ready",
      ]),
    ),
  )
  .expect("failed to run tauri-build");
}

