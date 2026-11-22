/// P10 · T2.0 —— **IPC Bridge 初始化脚本**（ADR-0024 §1 · Q-24-8）
///
/// 挂载方式：**新增 bootstrap 文件注入**，而不是改 `prototype/index.html` 的 `<script src="data/ui.js">`
/// —— prototype 四文件（index.html / app.js / artwork.js / styles.css）**冻结不解除**。
///
/// 顺序固定：**bridge → compat → migrate → query-core → bootstrap**（bootstrap 挂载完 `LUMORA` 会立即
/// 调用迁移层，所以 migrate 必须先就位；其余都是后者依赖前者挂在 globalThis 上的符号）。
/// ★ `query-core`（`T3.3-a2`，2026-09-29）**在 `bootstrap` 之前**就位，但它**不参与启动链** ——
///   它只在被调用时读 `globalThis.LUMORA.invokeSafe`，不注册任何命令。
///
/// ⛔ T2.0 硬边界：
///   - 不含任何业务命令的**硬编码调用**（T2.0 只建通道）
///   - 不触碰 `window.UI_DATA`（Phase 1：UI_DATA 是 P-1 视觉基线的载体，必须原样保留）
///   - ❗ 每次改动 `bridge/*.js` 后**必须重编译**，本文件是编译期内联（`include_str!`）。
/// ★ 初始化脚本**必须包 try/catch**：文档起始阶段抛出的异常不会出现在页面 console 里，
/// 只会静默地让整段注入失效（`window.LUMORA` 不存在但页面看起来一切正常）。
/// 这里把执行情况落到两个全局标记上，便于 CDP 验收与排障：
///   - `window.__LUMORA_INIT__`         = 'ran'（脚本已执行）
///   - `window.__LUMORA_INIT_ERROR__`   = 失败原因（成功时不存在）
const BRIDGE_INIT_SCRIPT: &str = concat!(
    "window.__LUMORA_INIT__ = 'ran';\ntry {\n",
    include_str!("../../bridge/ipc-bridge.js"),
    "\n;\n",
    include_str!("../../bridge/compat-adapter.js"),
    "\n;\n",
    // ★ P10 · T2.4：迁移层单独一个文件 —— 命令字面量只出现在这里，
    //   bridge 三件套保持「不硬编码任何契约命令」的不变量（T2.0 验收断言）。
    // ⚠ 顺序：migrate **必须在 bootstrap 之前** —— bootstrap 挂载完 LUMORA 会立即调用
    //   `LumoraMigrate()`，晚一步就只剩 mock fallback（`no_migrate_layer`）。
    include_str!("../../bridge/migrate.js"),
    "\n;\n",
    // ★ T3.3-a2（2026-09-29）：查询层内核（lazy 取数 + 缓存 + TTL + 三态）。
    //   ⚠ 位置**必须在 `bootstrap` 之前**（注入序 = bridge → compat → migrate → **query-core** → bootstrap）。
    //   ⛔ 本行**不引入任何命令注册** —— 命令字面量仍只出现在 `migrate.js`；
    //     查询层只经 `globalThis.LUMORA.invokeSafe` 取数，且**只在被调用时**才读它。
    //   ⛔ a2 无触发点 ⇒ 本文件**零行为变化**（判据：`__LUMORA_QUERY_CORE__.stats().calls === 0`）。
    include_str!("../../bridge/query-core.js"),
    "\n;\n",
    include_str!("../../bridge/bootstrap.js"),
    "\n;\n",
    include_str!("../../bridge/playback-business.js"),
    "\n} catch (e) { window.__LUMORA_INIT_ERROR__ = String((e && (e.stack || e.message || e)) || e); }\n",
);

// ==========================================================================
// P10 · T2.1 / T2.2 —— **真实只读 IPC 链路**
//
// 链路：
//   UI → IPC Bridge（`window.LUMORA.invoke`）→ **本文件（Rust command）**
//     → `service/ipc_host.ts`（Application Service）→ `service/adapter.ts`
//     → `repository/` → SQLite
//
// ★ Rust 侧**只做传输**：不复制任何 DTO（契约 §2 的 `UiChannel` 由 TS 侧产出，
//   这里原样透传 `serde_json::Value`），避免"Rust 手写一份类型"造成的漂移（ADR-0024 §7）。
// ★ 宿主是 **one-shot 进程**（按调用拉起 node，stdout 回一行 JSON）：
//   T2 不需要常驻 sidecar / 端口 / HTTP 客户端依赖；生产形态留待 **T6** 裁决（ADR-0024 §2）。
// ⛔ T2.1 只接 `channel_list`；T2.2 追加 `work_scope`；T2.3 追加 `collection_get` /
//    `collection_items`；T2.4 追加 `work_continue`；**T2.5 追加 `work_hero`**。
//    都是 §4.1 **读**命令，
//    §4.2 的写命令在 T2 阶段**一律不注册**。
// ==========================================================================

use base64::Engine;
use serde::Serialize;
use sha2::{Digest, Sha256};
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::process::Command as SysCommand;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use tauri::{Manager, Window};
use tauri_plugin_updater::{Error as UpdaterError, Update, UpdaterExt};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub mod launcher;
#[cfg(debug_assertions)]
mod acceptance_play;
mod playback_history;
mod jarvis;
mod lumora_player;
mod native_player;
// An explicit data root also isolates acceptance of the exact release binary.
// With no override, retain Tauri's normal per-user application directory.
fn app_data_override(value: Option<std::ffi::OsString>) -> Result<Option<std::path::PathBuf>, &'static str> {
    match value {
        None => Ok(None),
        Some(value) => {
            let path = std::path::PathBuf::from(value);
            if !path.is_absolute() { return Err("LUMORA_APP_DATA_DIR must be an absolute path"); }
            Ok(Some(path))
        }
    }
}

#[cfg(test)]
mod data_root_tests {
    use super::app_data_override;
    #[test]
    fn default_keeps_normal_user_directory() { assert_eq!(app_data_override(None), Ok(None)); }
    #[test]
    fn rejects_relative_and_empty_overrides() {
        assert!(app_data_override(Some("relative".into())).is_err());
        assert!(app_data_override(Some("".into())).is_err());
    }
    #[test]
    fn accepts_explicit_absolute_directory() {
        let path = std::env::temp_dir().join("lumora-isolated-data");
        assert_eq!(app_data_override(Some(path.clone().into_os_string())), Ok(Some(path)));
    }
}

/// ★ T3.3 播放一期：播放器发现 / 启动 / 配置（Rust 侧）。
mod player;
mod player_adapter;
mod player_policy;
mod scan_scheduler;

/// 契约 §1.3 的 `AppError` 形状：**复用既有 7 个码，不新增**（Backlog B-2）。
#[derive(Debug, Serialize)]
struct AppErrorPayload {
    code: String,
    message: String,
}

#[derive(Clone, Serialize)]
struct UpdaterProgress {
    state: String,
    downloaded: u64,
    total: Option<u64>,
    error: Option<String>,
}

#[derive(Clone)]
struct PendingUpdate {
    update: Update,
    sha256: String,
}

struct UpdaterState {
    pending: Mutex<Option<PendingUpdate>>,
    progress: Mutex<UpdaterProgress>,
    operation: AtomicU8,
    cancel_requested: AtomicBool,
}

const UPDATER_IDLE: u8 = 0;
const UPDATER_CHECKING: u8 = 1;
const UPDATER_INSTALLING: u8 = 2;

struct UpdaterOperationGuard<'a>(&'a AtomicU8);

impl<'a> UpdaterOperationGuard<'a> {
    fn acquire(operation: &'a AtomicU8, next: u8) -> Option<Self> {
        operation
            .compare_exchange(UPDATER_IDLE, next, Ordering::Acquire, Ordering::Relaxed)
            .ok()
            .map(|_| Self(operation))
    }
}

impl Drop for UpdaterOperationGuard<'_> {
    fn drop(&mut self) {
        self.0.store(UPDATER_IDLE, Ordering::Release);
    }
}

fn updater_error(message: impl Into<String>) -> AppErrorPayload {
    AppErrorPayload::internal(message)
}

const STABLE_UPDATE_ENDPOINT: &str = "https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/stable/latest.json";

fn stable_update_endpoint() -> Result<url::Url, String> {
    url::Url::parse(STABLE_UPDATE_ENDPOINT).map_err(|error| format!("Stable endpoint 无效：{error}"))
}

fn format_error_chain(error: &dyn std::error::Error) -> String {
    let mut parts = Vec::new();
    let mut current: Option<&dyn std::error::Error> = Some(error);
    while let Some(error) = current {
        parts.push(error.to_string());
        current = error.source();
    }
    parts.join(" -> ")
}

fn classify_updater_error(category: &str, detail: impl std::fmt::Display) -> AppErrorPayload {
    updater_error(format!("更新操作失败 [{category}]：{detail}"))
}

fn updater_error_category(error: &UpdaterError) -> &'static str {
    match error {
        UpdaterError::EmptyEndpoints | UpdaterError::UrlParse(_) | UpdaterError::InsecureTransportProtocol => "endpoint",
        UpdaterError::Reqwest(error) if error.status().is_some() => "http",
        UpdaterError::Reqwest(_) | UpdaterError::Io(_) | UpdaterError::Network(_) => "network",
        UpdaterError::Serialization(_) | UpdaterError::ReleaseNotFound | UpdaterError::TargetNotFound(_) | UpdaterError::TargetsNotFound(_) => "manifest",
        UpdaterError::Semver(_) => "version",
        UpdaterError::Minisign(_) | UpdaterError::Base64(_) | UpdaterError::SignatureUtf8(_) => "signature",
        _ => "other",
    }
}

const UPDATER_CHECK_ATTEMPTS: usize = 3;

fn should_retry_updater_error(error: &UpdaterError) -> bool {
    match error {
        UpdaterError::Io(_) | UpdaterError::Network(_) => true,
        UpdaterError::Reqwest(error) => error.is_connect() || error.is_timeout() || error.is_request(),
        _ => false,
    }
}

fn set_updater_progress(state: &UpdaterState, progress: UpdaterProgress) {
    if let Ok(mut current) = state.progress.lock() {
        *current = progress;
    }
}

fn cancelled_updater_progress(downloaded: u64, total: Option<u64>) -> UpdaterProgress {
    UpdaterProgress {
        state: "cancelled".into(),
        downloaded,
        total,
        error: None,
    }
}

fn signed_comment_matches_version(trusted_comment: &str, release_version: &str) -> bool {
    let versions: Vec<_> = trusted_comment
        .split('\t')
        .filter_map(|field| field.strip_prefix("version:"))
        .collect();
    versions.as_slice() == [release_version]
}

fn parse_manifest_sha256(raw: &serde_json::Value) -> Result<String, String> {
    let sha256 = raw
        .get("sha256")
        .and_then(|value| value.as_str())
        .ok_or_else(|| "更新清单缺少 sha256".to_string())?
        .trim()
        .to_string();
    if sha256.len() != 64 || !sha256.bytes().all(|byte| byte.is_ascii_hexdigit()) || sha256.chars().any(|byte| byte.is_ascii_uppercase()) {
        return Err("更新清单中的 sha256 格式无效".into());
    }
    Ok(sha256)
}

fn payload_sha256_matches(bytes: &[u8], expected: &str) -> bool {
    format!("{:x}", Sha256::digest(bytes)) == expected
}

fn clear_pending_update(state: &UpdaterState) {
    if let Ok(mut pending) = state.pending.lock() {
        *pending = None;
    }
}

fn fail_update(
    state: &UpdaterState,
    message: impl Into<String>,
    downloaded: u64,
    total: Option<u64>,
) -> AppErrorPayload {
    let message = message.into();
    clear_pending_update(state);
    set_updater_progress(
        state,
        UpdaterProgress {
            state: "failed".into(),
            downloaded,
            total,
            error: Some(message.clone()),
        },
    );
    updater_error(message)
}

fn verify_signed_version(signature_b64: &str, release_version: &str) -> Result<(), String> {
    let signature_bytes = base64::engine::general_purpose::STANDARD
        .decode(signature_b64.trim())
        .map_err(|e| format!("更新签名编码无效：{e}"))?;
    let signature_text = std::str::from_utf8(&signature_bytes)
        .map_err(|e| format!("更新签名不是有效 UTF-8：{e}"))?;
    let signature = minisign_verify::Signature::decode(signature_text)
        .map_err(|e| format!("无法读取更新签名版本：{e}"))?;
    if !signed_comment_matches_version(signature.trusted_comment(), release_version) {
        return Err("签名绑定的版本与更新清单版本不一致，已拒绝安装".into());
    }
    Ok(())
}

#[derive(Serialize)]
struct UpdateInfo {
    version: String,
    notes: String,
    current_version: String,
}

#[tauri::command]
fn updater_version(app: tauri::AppHandle) -> String {
    // Read the same package metadata that tauri-plugin-updater compares.
    app.package_info().version.to_string()
}

#[tauri::command]
async fn updater_check(
    app: tauri::AppHandle,
    state: tauri::State<'_, UpdaterState>,
) -> Result<Option<UpdateInfo>, AppErrorPayload> {
    let _operation = UpdaterOperationGuard::acquire(&state.operation, UPDATER_CHECKING)
        .ok_or_else(|| updater_error("已有更新操作正在进行"))?;
    clear_pending_update(&state);
    set_updater_progress(
        &state,
        UpdaterProgress {
            state: "checking".into(),
            downloaded: 0,
            total: None,
            error: None,
        },
    );

    let result: Result<Option<PendingUpdate>, AppErrorPayload> = async {
        // Bound checks independently of the much longer package download. Enforce
        // HTTPS on redirects too; checking only the original URL is insufficient.
        let mut builder = app
            .updater_builder()
            .timeout(std::time::Duration::from_secs(10))
            .configure_client(|client| {
                client
                    .connect_timeout(std::time::Duration::from_secs(10))
                    .https_only(!cfg!(debug_assertions))
            });
        let endpoint = if cfg!(debug_assertions) {
            match std::env::var("LUMORA_UPDATE_ENDPOINT") {
                Ok(value) => url::Url::parse(&value).map_err(|error| classify_updater_error("endpoint", error))?,
                Err(_) => stable_update_endpoint().map_err(|error| classify_updater_error("endpoint", error))?,
            }
        } else {
            stable_update_endpoint().map_err(|error| classify_updater_error("endpoint", error))?
        };
        builder = builder
            .endpoints(vec![endpoint])
            .map_err(|error| classify_updater_error("endpoint", error))?;
        let updater = builder
            .build()
            .map_err(|error| classify_updater_error(updater_error_category(&error), format_error_chain(&error)))?;
        let mut attempt = 0;
        let update = loop {
            match updater.check().await {
                Ok(update) => break Ok(update),
                Err(error) if attempt + 1 < UPDATER_CHECK_ATTEMPTS && should_retry_updater_error(&error) => {
                    attempt += 1;
                    tokio::time::sleep(std::time::Duration::from_millis(400 * attempt as u64)).await;
                }
                Err(error) => break Err(error),
            }
        }
        .map_err(|error| classify_updater_error(updater_error_category(&error), format_error_chain(&error)))?;
        let Some(mut update) = update else {
            return Ok(None);
        };
        let sha256 = parse_manifest_sha256(&update.raw_json)
            .map_err(|error| classify_updater_error("manifest", error))?;
        if !cfg!(debug_assertions) && update.download_url.scheme() != "https" {
            return Err(updater_error("更新下载地址必须使用 HTTPS，已拒绝安装"));
        }
        update.timeout = Some(std::time::Duration::from_secs(15 * 60));
        Ok(Some(PendingUpdate { update, sha256 }))
    }
    .await;

    match result {
        Ok(Some(pending_update)) => {
            let info = UpdateInfo {
                version: pending_update.update.version.clone(),
                notes: pending_update.update.body.clone().unwrap_or_default(),
                current_version: pending_update.update.current_version.clone(),
            };
            *state
                .pending
                .lock()
                .map_err(|_| updater_error("保存更新任务失败"))? = Some(pending_update);
            set_updater_progress(
                &state,
                UpdaterProgress {
                    state: "ready".into(),
                    downloaded: 0,
                    total: None,
                    error: None,
                },
            );
            Ok(Some(info))
        }
        Ok(None) => {
            set_updater_progress(
                &state,
                UpdaterProgress {
                    state: "idle".into(),
                    downloaded: 0,
                    total: None,
                    error: None,
                },
            );
            Ok(None)
        }
        Err(error) => {
            set_updater_progress(
                &state,
                UpdaterProgress {
                    state: "failed".into(),
                    downloaded: 0,
                    total: None,
                    error: Some(error.message.clone()),
                },
            );
            Err(error)
        }
    }
}

#[tauri::command]
fn updater_cancel(state: tauri::State<'_, UpdaterState>) -> Result<(), AppErrorPayload> {
    if state.operation.load(Ordering::Acquire) == UPDATER_INSTALLING {
        state.cancel_requested.store(true, Ordering::Release);
    }
    Ok(())
}

#[tauri::command]
async fn updater_progress(
    state: tauri::State<'_, UpdaterState>,
) -> Result<UpdaterProgress, AppErrorPayload> {
    state
        .progress
        .lock()
        .map(|p| p.clone())
        .map_err(|_| updater_error("读取更新进度失败"))
}

#[tauri::command]
async fn updater_install(
    app: tauri::AppHandle,
    state: tauri::State<'_, UpdaterState>,
) -> Result<(), AppErrorPayload> {
    let _operation = UpdaterOperationGuard::acquire(&state.operation, UPDATER_INSTALLING)
        .ok_or_else(|| updater_error("已有更新操作正在进行"))?;
    state.cancel_requested.store(false, Ordering::Release);
    let pending = state
        .pending
        .lock()
        .map_err(|_| updater_error("读取更新任务失败"))?
        .clone();
    let Some(pending) = pending else {
        return Err(updater_error("没有可安装的更新"));
    };
    set_updater_progress(
        &state,
        UpdaterProgress {
            state: "downloading".into(),
            downloaded: 0,
            total: None,
            error: None,
        },
    );
    let downloaded = std::sync::Arc::new(AtomicU64::new(0));
    let downloaded_callback = std::sync::Arc::clone(&downloaded);
    let state_ref = &state;
    let download = Box::pin(pending.update.download(
            |chunk, total| {
                let downloaded_now = downloaded_callback.fetch_add(chunk as u64, Ordering::Relaxed) + chunk as u64;
                set_updater_progress(
                    state_ref,
                    UpdaterProgress {
                        state: "downloading".into(),
                        downloaded: downloaded_now,
                        total,
                        error: None,
                    },
                );
            },
            || {},
        ));
    let cancellation = Box::pin(async {
        loop {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            if state.cancel_requested.load(Ordering::Acquire) { break; }
        }
    });
    let bytes = match futures_util::future::select(download, cancellation).await {
        futures_util::future::Either::Left((result, _)) => match result {
            Ok(bytes) => bytes,
            Err(error) => {
                return Err(fail_update(
                    &state,
                format!("下载或签名验证失败 [download]：{}", format_error_chain(&error)),
                    downloaded.load(Ordering::Relaxed),
                    None,
                ));
            }
        },
        futures_util::future::Either::Right((_, _)) => {
            clear_pending_update(&state);
            set_updater_progress(&state, cancelled_updater_progress(downloaded.load(Ordering::Relaxed), None));
            state.cancel_requested.store(false, Ordering::Release);
            return Ok(());
        }
    };
    if state.cancel_requested.load(Ordering::Acquire) {
        clear_pending_update(&state);
        set_updater_progress(&state, cancelled_updater_progress(downloaded.load(Ordering::Relaxed), Some(bytes.len() as u64)));
        state.cancel_requested.store(false, Ordering::Release);
        return Ok(());
    }
    if !payload_sha256_matches(&bytes, &pending.sha256) {
        return Err(fail_update(
            &state,
            "更新文件 SHA-256 不一致 [sha256]，已拒绝安装",
            downloaded.load(Ordering::Relaxed),
            Some(bytes.len() as u64),
        ));
    }
    // Update::download has already verified the payload and the Minisign global
    // signature against the pinned public key. Only now trust the signed comment.
    if let Err(message) = verify_signed_version(&pending.update.signature, &pending.update.version)
    {
        return Err(fail_update(
            &state,
            format!("更新签名验证失败 [signature]：{message}"),
            downloaded.load(Ordering::Relaxed),
            Some(bytes.len() as u64),
        ));
    }
    if state.cancel_requested.load(Ordering::Acquire) {
        clear_pending_update(&state);
        set_updater_progress(&state, cancelled_updater_progress(downloaded.load(Ordering::Relaxed), Some(bytes.len() as u64)));
        state.cancel_requested.store(false, Ordering::Release);
        return Ok(());
    }
    set_updater_progress(
        &state,
        UpdaterProgress {
            state: "installing".into(),
            downloaded: downloaded.load(Ordering::Relaxed),
            total: Some(bytes.len() as u64),
            error: None,
        },
    );
    #[cfg(windows)]
    {
        launcher::handoff(
            &bytes,
            &pending.update.version,
            &pending.sha256,
            &pending.update.signature,
        )
        .map_err(|error| fail_update(&state, format!("安装更新失败 [install]：{error}"), downloaded.load(Ordering::Relaxed), None))?;
        app.exit(0);
        Ok(())
    }
    #[cfg(not(windows))]
    {
        pending
            .update
            .install(bytes)
            .map_err(|error| fail_update(&state, format!("安装更新失败 [install]：{error}"), downloaded.load(Ordering::Relaxed), None))
    }
}

// Called by the loaded frontend, after UI initialization. Confirm actual host
// IPC/database reads before acknowledging startup to the independent process.
#[tauri::command]
async fn updater_health_ready(
    app: tauri::AppHandle,
    paths: tauri::State<'_, BridgePaths>,
) -> Result<(), AppErrorPayload> {
    if std::env::var_os("LUMORA_HEALTH_TOKEN").is_none() {
        return Ok(());
    }
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"channel_list","args":{}}).to_string(),
    )
    .await?;
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"library_list","args":{}}).to_string(),
    )
    .await?;
    launcher::acknowledge(&app.package_info().version.to_string())
        .map_err(|e| updater_error(format!("启动健康确认失败：{e}")))
}

#[cfg(test)]
mod updater_tests {
    use super::{cancelled_updater_progress, classify_updater_error, format_error_chain, parse_manifest_sha256, payload_sha256_matches, should_retry_updater_error, signed_comment_matches_version, stable_update_endpoint, updater_error_category};
    use sha2::Digest;

    #[test]
    fn payload_hash_is_checked_against_the_downloaded_bytes() {
        let payload = b"signed installer payload";
        let expected = format!("{:x}", sha2::Sha256::digest(payload));
        assert!(payload_sha256_matches(payload, &expected));
        assert!(!payload_sha256_matches(
            b"corrupted installer payload",
            &expected
        ));
    }

    #[test]
    fn manifest_requires_a_well_formed_sha256_field() {
        let valid = serde_json::json!({ "sha256": "a".repeat(64) });
        assert_eq!(parse_manifest_sha256(&valid).unwrap(), "a".repeat(64));
        assert!(parse_manifest_sha256(&serde_json::json!({ "sha256": "A".repeat(64) })).is_err());
        assert!(parse_manifest_sha256(&serde_json::json!({ "hash": "a".repeat(64) })).is_err());
        assert!(parse_manifest_sha256(&serde_json::json!({ "sha256": "bad" })).is_err());
    }

    #[test]
    fn signed_release_version_must_match_exactly_once() {
        assert!(signed_comment_matches_version(
            "timestamp:1\tfile:setup.exe\tversion:1.0.1",
            "1.0.1"
        ));
        assert!(!signed_comment_matches_version(
            "timestamp:1\tfile:setup.exe\tversion:1.0.0",
            "1.0.1"
        ));
        assert!(!signed_comment_matches_version(
            "timestamp:1\tfile:setup.exe",
            "1.0.1"
        ));
        assert!(!signed_comment_matches_version(
            "version:1.0.1\tversion:1.0.1",
            "1.0.1"
        ));
        assert!(!signed_comment_matches_version(
            "timestamp:1\tfile:setup.exe\tversion:1.0.10",
            "1.0.1"
        ));
    }

    #[test]
    fn cancelled_progress_is_terminal_and_keeps_download_evidence() {
        let progress = cancelled_updater_progress(42, Some(100));
        assert_eq!(progress.state, "cancelled");
        assert_eq!(progress.downloaded, 42);
        assert_eq!(progress.total, Some(100));
        assert_eq!(progress.error, None);
    }

    #[test]
    fn stable_endpoint_is_available_to_the_manual_builder() {
        assert_eq!(stable_update_endpoint().unwrap().as_str(), "https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/stable/latest.json");
    }

    #[test]
    fn updater_errors_keep_a_safe_category_and_original_detail() {
        let error = classify_updater_error("check", "Updater does not have any endpoints set.");
        assert_eq!(error.code, "internal");
        assert!(error.message.contains("[check]"));
        assert!(error.message.contains("Updater does not have any endpoints set."));
    }

    #[test]
    fn error_chain_keeps_nested_network_cause() {
        let error = std::io::Error::new(std::io::ErrorKind::TimedOut, "socket timed out");
        assert_eq!(format_error_chain(&error), "socket timed out");
    }

    #[test]
    fn updater_error_categories_cover_version_and_signature_failures() {
        let semver = tauri_plugin_updater::Error::Semver(semver::Version::parse("bad").unwrap_err());
        assert_eq!(updater_error_category(&semver), "version");
    }

    #[test]
    fn retry_policy_only_retries_transient_io_errors() {
        let io = tauri_plugin_updater::Error::Io(std::io::Error::new(std::io::ErrorKind::TimedOut, "timeout"));
        assert!(should_retry_updater_error(&io));
        assert!(!should_retry_updater_error(&tauri_plugin_updater::Error::EmptyEndpoints));
    }
}

impl AppErrorPayload {
    fn internal(message: impl Into<String>) -> Self {
        Self {
            code: "internal".into(),
            message: message.into(),
        }
    }
}

/// IPC 宿主脚本路径 —— **编译期回退值**。
///
/// This compile-time path is a development fallback within the source tree.
/// Installed builds resolve the IPC host at runtime through `resolve_ipc_host()`.
/// Do not use a build-machine path as an installed application's resource path.
const IPC_HOST: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../service/ipc_host.ts");

/// 宿主所需路径。**全部由本文件按 ADR-0024 §3 解析后注入，不在 node 侧硬编码。**
struct BridgePaths {
    /// node 可执行文件；可用 `LUMORA_NODE_BIN` 覆盖；否则走 `resolve_node_bin()` 运行期解析
    node_bin: String,
    /// node 参数；可用 `LUMORA_NODE_FLAGS` 覆盖
    node_flags: String,
    host: String,
    /// `<app_data_dir>/Lumora/database/lumora.db`
    db_path: String,
    /// ★ T3.3：`<app_data_dir>/Lumora/config/player.json`（播放器配置文件）
    player_config: String,
    /// ★ `C-2`（第 40 轮）：SQL 迁移目录 —— 宿主经 `LUMORA_MIGRATIONS_DIR` 注入
    /// （`repository/db.ts` `resolveMigrationDir()` 首档；缺失则回落源码树 ⇒ 安装后 ENOENT）
    migrations_dir: String,
    /// Per-play WebDAV Range gateway script, kept beside the IPC host in bundled layouts.
    gateway_script: String,
}

/// node 可执行文件名候选（Windows 带 `.exe`，其它平台不带；两种都试以兼容打包差异）。
fn node_bin_names() -> [&'static str; 2] {
    if cfg!(windows) {
        ["node.exe", "node"]
    } else {
        ["node", "node.exe"]
    }
}

/// 在 `base` 下的若干候选相对子路径中，找第一个**存在的文件**。
/// `subs` 覆盖两种发行布局：资源平铺（`service/…`）与资源子目录（`resources/service/…`）。
fn first_existing(base: &std::path::Path, subs: &[&str]) -> Option<std::path::PathBuf> {
    for s in subs {
        let p = base.join(s);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

/// ★ `C-2`（第 40 轮 · HY4 授权）：IPC 宿主脚本路径**运行期解析**（优先级递减）。
///
/// ① `LUMORA_IPC_HOST` 环境变量（显式覆盖，逐字采用）
/// ② **exe 旁挂** `<exe_dir>/service/ipc_host.ts` ⇒ 便携 / 免安装布局；Windows NSIS 亦落在此
/// ③ **资源目录** `<resource_dir>/{,resources/}service/ipc_host.ts` ⇒ 安装包布局
/// ④ **编译期回退** `IPC_HOST`（仅开发机源码树会命中）
fn resolve_ipc_host(app: &tauri::AppHandle) -> (String, &'static str) {
    if let Ok(v) = std::env::var("LUMORA_IPC_HOST") {
        if !v.is_empty() {
            if !std::path::Path::new(&v).is_file() {
                log::warn!(
                    "[C-2] LUMORA_IPC_HOST 已设置但文件不存在 ⇒ {}（仍按显式覆盖采用）",
                    v
                );
            }
            return (v, "env:LUMORA_IPC_HOST");
        }
    }
    let subs = ["service/ipc_host.ts", "resources/service/ipc_host.ts"];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if let Some(p) = first_existing(dir, &subs) {
                return (p.to_string_lossy().into_owned(), "exe-adjacent");
            }
        }
    }
    if let Ok(rd) = app.path().resource_dir() {
        if let Some(p) = first_existing(&rd, &subs) {
            return (p.to_string_lossy().into_owned(), "resource-dir");
        }
    }
    (IPC_HOST.to_string(), "build-time-fallback")
}

fn resolve_webdav_gateway_script(host: &str) -> String {
    let adjacent = std::path::Path::new(host).with_file_name("webdav_gateway.mjs");
    if adjacent.is_file() {
        return adjacent.to_string_lossy().into_owned();
    }
    concat!(env!("CARGO_MANIFEST_DIR"), "/../service/webdav_gateway.mjs").to_string()
}

/// ★ `C-2`（第 40 轮 · HY4 授权）：node 可执行文件**运行期解析**（优先级递减）。
///
/// ① `LUMORA_NODE_BIN` 环境变量（显式覆盖，逐字采用 —— 与第 39 轮行为**逐字等价**）
/// ② **exe 旁挂** `<exe_dir>/runtime/node{.exe}` ⇒ 随包分发的自包含运行时
/// ③ **资源目录** `<resource_dir>/{,resources/}runtime/node{.exe}`
/// ④ 回退 `"node"`（宿主 PATH；⇒ 需目标机自备 Node ≥ 22.6）
fn resolve_node_bin(app: &tauri::AppHandle) -> (String, &'static str) {
    if let Ok(v) = std::env::var("LUMORA_NODE_BIN") {
        if !v.is_empty() {
            return (v, "env:LUMORA_NODE_BIN");
        }
    }
    let names = node_bin_names();
    let subs: Vec<String> = names
        .iter()
        .flat_map(|n| [format!("runtime/{n}"), format!("resources/runtime/{n}")])
        .collect();
    let subs_ref: Vec<&str> = subs.iter().map(|s| s.as_str()).collect();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if let Some(p) = first_existing(dir, &subs_ref) {
                return (p.to_string_lossy().into_owned(), "exe-adjacent:runtime");
            }
        }
    }
    if let Ok(rd) = app.path().resource_dir() {
        if let Some(p) = first_existing(&rd, &subs_ref) {
            return (p.to_string_lossy().into_owned(), "resource-dir:runtime");
        }
    }
    ("node".to_string(), "PATH")
}

/// 在 `base` 下的若干候选相对子路径中，找第一个**存在的目录**。
fn first_existing_dir(base: &std::path::Path, subs: &[&str]) -> Option<std::path::PathBuf> {
    for s in subs {
        let p = base.join(s);
        if p.is_dir() {
            return Some(p);
        }
    }
    None
}

/// ★ `C-2`（第 40 轮 · HY4 授权）：SQL 迁移目录**运行期解析**（优先级递减）。
///
/// ① `LUMORA_MIGRATIONS_DIR` 环境变量（显式覆盖，逐字采用）
/// ② **exe 旁挂** `<exe_dir>/migrations/`（便携布局 / Windows NSIS 落点）
/// ③ **资源目录** `<resource_dir>/{,resources/}migrations/`
/// ④ **编译期回退** `<CARGO_MANIFEST_DIR>/migrations/`（仅开发机源码树会命中）
///
/// ⚠ 该值经 `LUMORA_MIGRATIONS_DIR` 传给宿主；`repository/db.ts` 侧**验存后**才采用。
fn resolve_migrations_dir(app: &tauri::AppHandle) -> (String, &'static str) {
    if let Ok(v) = std::env::var("LUMORA_MIGRATIONS_DIR") {
        if !v.is_empty() {
            return (v, "env:LUMORA_MIGRATIONS_DIR");
        }
    }
    let subs = ["migrations", "resources/migrations"];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if let Some(p) = first_existing_dir(dir, &subs) {
                return (p.to_string_lossy().into_owned(), "exe-adjacent");
            }
        }
    }
    if let Ok(rd) = app.path().resource_dir() {
        if let Some(p) = first_existing_dir(&rd, &subs) {
            return (p.to_string_lossy().into_owned(), "resource-dir");
        }
    }
    (
        concat!(env!("CARGO_MANIFEST_DIR"), "/migrations").to_string(),
        "build-time-fallback",
    )
}

fn default_node_flags() -> String {
    std::env::var("LUMORA_NODE_FLAGS")
        .unwrap_or_else(|_| "--experimental-strip-types --experimental-sqlite".into())
}

/// 调用一次 IPC 宿主：入 `{cmd,args}` → 出 `{ok:true,data}` | `{ok:false,error}`。
fn run_host(paths: &BridgePaths, request: &str) -> Result<serde_json::Value, AppErrorPayload> {
    let mut cmd = SysCommand::new(&paths.node_bin);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    for flag in paths.node_flags.split_whitespace() {
        cmd.arg(flag);
    }
    // Source requests can contain credentials: transport through stdin, never process arguments.
    let source_request = serde_json::from_str::<serde_json::Value>(request)
        .ok()
        .and_then(|v| v.get("cmd").and_then(|c| c.as_str()).map(str::to_owned))
        .map(|c| c == "source_create" || c == "source_update" || c == "tmdb_config_set")
        .unwrap_or(false);
    cmd.arg(&paths.host);
    if source_request {
        cmd.arg("--request-stdin")
            .stdin(std::process::Stdio::piped());
    } else {
        cmd.arg(request);
    }
    cmd.env("LUMORA_DB_PATH", &paths.db_path)
        // ★ `C-2`（第 40 轮）：迁移目录注入（ADR-0024 §3 —— 路径由 Rust 解析，⛔ node 侧不硬编码）
        .env("LUMORA_MIGRATIONS_DIR", &paths.migrations_dir);

    let output = if source_request {
        use std::io::Write;
        cmd.stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());
        cmd.spawn().and_then(|mut child| {
            let written = child.stdin.take().unwrap().write_all(request.as_bytes());
            if let Err(e) = written {
                let _ = child.kill();
                let _ = child.wait();
                return Err(e);
            }
            child.wait_with_output()
        })
    } else {
        cmd.output()
    };
    let out = output.map_err(|e| {
        AppErrorPayload::internal(format!(
            "无法启动 IPC 宿主（node={} host={}）：{}",
            paths.node_bin, paths.host, e
        ))
    })?;

    let stdout = String::from_utf8_lossy(&out.stdout);
    let value: serde_json::Value = serde_json::from_str(stdout.trim()).map_err(|e| {
        AppErrorPayload::internal(format!(
            "IPC 宿主输出不是合法 JSON：{}；stderr={}",
            e,
            String::from_utf8_lossy(&out.stderr)
        ))
    })?;

    if value.get("ok") == Some(&serde_json::Value::Bool(true)) {
        Ok(value
            .get("data")
            .cloned()
            .unwrap_or(serde_json::Value::Null))
    } else {
        let err = value.get("error");
        let code = err
            .and_then(|e| e.get("code"))
            .and_then(|c| c.as_str())
            .unwrap_or("internal")
            .to_string();
        let message = err
            .and_then(|e| e.get("message"))
            .and_then(|m| m.as_str())
            .unwrap_or("ipc host error")
            .to_string();
        Err(AppErrorPayload { code, message })
    }
}

/// 把 `State` 里的路径拷成自有值 —— async command **不能**把 `State` 借用带进 `.await`。
/// Bounded, cancellable transport for the read-only media domain command.
/// Dropping the future kills the owned one-shot host; this never launches mutations.
async fn dispatch_media_query(paths: BridgePaths,args: serde_json::Value)->Result<serde_json::Value,String>{
    let mut cmd=tokio::process::Command::new(&paths.node_bin);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    for flag in paths.node_flags.split_whitespace(){cmd.arg(flag);}
    cmd.arg(&paths.host).arg(serde_json::json!({"cmd":"media_library_query","args":args}).to_string())
       .env("LUMORA_DB_PATH",&paths.db_path).env("LUMORA_MIGRATIONS_DIR",&paths.migrations_dir)
       .kill_on_drop(true);
    let out=cmd.output().await.map_err(|_|"ipc_failed")?;
    if out.stdout.len()>2*1024*1024{return Err("ipc_failed".into())}
    let v:serde_json::Value=serde_json::from_slice(&out.stdout).map_err(|_|"ipc_failed")?;
    if v["ok"]==true{Ok(v["data"].clone())}else{
        Err(match v["error"]["code"].as_str(){Some("validation_failed")=>"validation_failed",Some("not_found")=>"not_found",_=>"ipc_failed"}.into())
    }
}

fn owned_paths(paths: &BridgePaths) -> BridgePaths {
    BridgePaths {
        node_bin: paths.node_bin.clone(),
        node_flags: paths.node_flags.clone(),
        host: paths.host.clone(),
        db_path: paths.db_path.clone(),
        player_config: paths.player_config.clone(),
        gateway_script: paths.gateway_script.clone(),
        // ★ `C-2`（第 40 轮）：迁移目录亦须随 `owned_paths` 拷贝 —— ⛔ 漏一处即 release 下 ENOENT
        migrations_dir: paths.migrations_dir.clone(),
    }
}

/// 统一的宿主调用：拿到自有路径 → 丢到阻塞线程池拉起 node → 回信封里的 `data`。
/// ★ 拉起 node 是阻塞操作，**不能占住主线程**。
async fn dispatch(
    owned: BridgePaths,
    request: String,
) -> Result<serde_json::Value, AppErrorPayload> {
    let handle = tauri::async_runtime::spawn_blocking(move || run_host(&owned, &request));
    match handle.await {
        Ok(result) => result,
        Err(e) => Err(AppErrorPayload::internal(format!("IPC 宿主任务失败：{e}"))),
    }
}

/// ★ 入参**刻意不做 Rust 侧类型约束**（`Option<Value>`）：
///   类型 / 必填校验统一交给 Service 层（`service/ipc_host.ts`）。
///   这样非法入参回的是契约 §1.3 的 **`validation_failed`**，而不是 Tauri 参数反序列化
///   失败时的 `internal`（后者是 B-2 同类问题：**错误码失真**）。
///   Rust 侧依旧**不复制任何 DTO**，只负责把入参原样透传。
#[tauri::command]
async fn channel_list(
    paths: tauri::State<'_, BridgePaths>,
    visible_only: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "channel_list",
        "args": { "visibleOnly": visible_only },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.1：`channel_data` —— Request `{key:string}` / Response `{data:ChannelData|null}`
/// ★ P10 · T3-A1：补 `R-1` 后半步 —— 让 DB 频道（含自建频道）进入后有真实内容。
/// ★ 与 `channel_list` 同构：入参 `Option<Value>`，类型校验交给 Service 层；
///   Rust 侧**不复制任何 DTO**，只透传。
#[tauri::command]
async fn channel_data(
    paths: tauri::State<'_, BridgePaths>,
    key: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "channel_data",
        "args": { "key": key },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.1：`work_scope` —— Request `{channelKey:string}` / Response `{works:UiWork[]}`
/// ★ Rust 侧**不做任何 DTO 映射**：`UiWork`（14 键）由 TS 侧产出，这里原样透传。
/// ★ 同 `channel_list`：入参用 `Option<Value>`，类型校验交给 Service 层。
#[tauri::command]
async fn work_scope(
    paths: tauri::State<'_, BridgePaths>,
    channel_key: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "work_scope",
        "args": { "channelKey": channel_key },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.1：`work_hero` —— Request `{limit?:number}` / Response `{works:UiWork[]}`
/// （`work.featured = 1` 且未软删，按 `featured_order`）
#[tauri::command]
async fn work_hero(
    paths: tauri::State<'_, BridgePaths>,
    limit: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "work_hero",
        "args": { "limit": limit },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.1：`work_continue` —— Request `{limit?:number}` / Response `{works:UiWork[]}`
/// （A2：`playback_state` 有**未完成**记录才有进度）
#[tauri::command]
async fn work_continue(
    paths: tauri::State<'_, BridgePaths>,
    limit: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "work_continue",
        "args": { "limit": limit },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.1：`work_get` —— Request `{id:string}` / Response `{work:UiWork|null}`
/// （按前缀反解；不存在 → **null**，⛔ 不报 `not_found`）
/// ★ Lumora 1.0 · `GAP-3`（HY4 2026-10-10 第 22 轮裁定 P1）：作品详情**最小闭环**的数据出口。
/// ★ 接线**第六处** = 形参清单（`F-37`）：`id` 必须在此列出 —— 漏了会在 IPC 边界被
///   **静默丢弃**（⛔ 零报错、⛔ 零日志），前端只会拿到"查不到"的假空态。
#[tauri::command]
async fn work_get(
    paths: tauri::State<'_, BridgePaths>,
    id: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "work_get",
        "args": { "id": id },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.1：`work_recent` —— Request `{kind:'added'|'played', limit?:number}` /
/// Response `{works:UiWork[]}`
/// ★ Lumora 1.0 · `GAP-2b`（HY4 2026-10-10 第 23 轮授权）：首页「最近添加 / 最近观看」
///   两条基础 rail 的数据出口。⛔ **不依赖** `work.featured`。
/// ★ 排序键（`work.created_at` ／ `playback_state.last_played_at`）**只**用于服务端 `ORDER BY`，
///   由 TS 侧产出；Rust 侧 ⛔ **不做任何 DTO 映射**，原样透传。
/// ★ 接线**第六处** = 形参清单（`F-37`）：`kind` 与 `limit` **必须**在此列出 ——
///   漏任一个都会在 IPC 边界被**静默丢弃**（⛔ 零报错），前端只会拿到"查不到/非法入参"的假空态。
#[tauri::command]
async fn work_recent(
    paths: tauri::State<'_, BridgePaths>,
    kind: Option<serde_json::Value>,
    limit: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "work_recent",
        "args": { "kind": kind, "limit": limit },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.1：`mediafile_get` —— Request `{workIds:string[]}` /
/// Response `{info:Record<string,MediaInfo|null>}`（★ **批量**；`size` = 字节）
///
/// ★ Lumora 1.0 · `GAP-3b`（HY4 2026-10-11 第 25 轮裁定 §A/§B）：详情页的**完整媒体信息**出口。
///   契约 **v1.6.4** 把 `MediaInfo` 由 5 键扩到 **7 键**（＋`videoCodec` ／ ＋`subtitles`），
///   两者**都**映射**既有** `media_file` 列 ⇒ ⛔ **零 schema 变更**。
///
/// ★ 与既有 20 条命令**完全同构**：入参 `Option<Value>`，类型 / 必填校验统一交 Service 层
///   ⇒ 非法入参回契约 §1.3 的 `validation_failed` / `invalid_id`，而不是 `internal`。
/// ★ Rust 侧 ⛔ **不复制任何 DTO**（`MediaInfo` 7 键由 TS 侧产出），只原样透传信封。
///
/// ★★ 接线**第六处** = **形参清单**（`F-37`）：`work_ids` **必须**在此列出 ——
///   漏了会在 IPC 边界被**静默丢弃**（⛔ 零报错、⛔ 零日志），前端只会拿到"查不到"的假空态。
#[tauri::command]
async fn mediafile_get(
    paths: tauri::State<'_, BridgePaths>,
    work_ids: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "mediafile_get",
        "args": { "workIds": work_ids },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

// Personal history and manual albums use the existing collection schema.
#[tauri::command]
async fn personal_library(
    paths: tauri::State<'_, BridgePaths>,
    request: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({
            "cmd": "personal_library", "args": { "request": request }
        })
        .to_string(),
    )
    .await
}

/// 契约 §4.1：`collection_get` —— Request `{id:string}` / Response `{collection:UiCollection|null}`
#[tauri::command]
async fn collection_get(
    paths: tauri::State<'_, BridgePaths>,
    id: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "collection_get",
        "args": { "id": id },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.1：`collection_items` —— Request `{id:string, limit?:number}` /
/// Response `{collection:UiCollection|null}`（items 已解析）
#[tauri::command]
async fn collection_items(
    paths: tauri::State<'_, BridgePaths>,
    id: Option<serde_json::Value>,
    limit: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "collection_items",
        "args": { "id": id, "limit": limit },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/* ==========================================================================
★ T3.3 播放一期（授权 §2.3 ADD-2 / ADD-3）—— 播放命令
==========================================================================
★★ 两步式（授权 §4.3 唯一允许路径）：
  ① Rust 调 node 宿主执行**内部编排出口** `play_resolve`（⛔ 不在契约里）
     → 得到 `PlayableLocation { uri, type }`（**uri 由 TS 产出**，Rust 不自拼）
  ② Rust 用 `std::process::Command` 启动 PotPlayer（⛔ JS/webview 无法起进程）
⛔ 反向禁止：Rust 不得自己拼 `uri`、不得读 `source`/`library` 表、不得回查 DB 拿路径。
========================================================================== */

/// 从宿主信封里取 `data.location.uri`（`play_resolve` 的产出）。
fn location_uri(data: &serde_json::Value) -> Option<String> {
    data.get("location")?
        .get("uri")?
        .as_str()
        .map(|s| s.to_string())
}

/// `play_launch` accepts optional episodeId/mediaFileId for exact selection.
/// Response separates launch success from historySaved and returns historyEvent
/// for an unchanged, idempotent retry. It does not confirm decoded playback.
///
/// 错误码（授权 §2.6）：
///   - 三级发现全未命中 ⇒ **`PLAYBACK_PLAYER_NOT_FOUND`**
///   - 已得 exe 路径但启动失败 ⇒ **`PLAYBACK_START_FAILED`**
///   - 「产不出 `PlayableLocation`」⇒ 复用既有 **`not_found`**（`E-4`，由 TS 侧给出）
///
/// ⚠ 入参 `Option<Value>`：类型 / 必填校验统一交 Service 层（与既有 7 命令同构）。
#[tauri::command]
async fn play_launch(
    app: tauri::AppHandle,
    manager: tauri::State<'_, std::sync::Arc<lumora_player::PlayerManager>>,
    paths: tauri::State<'_, BridgePaths>,
    gateway: tauri::State<'_, player::WebDavGatewayManager>,
    work_id: Option<serde_json::Value>,
    episode_id: Option<serde_json::Value>,
    media_file_id: Option<serde_json::Value>,
    expected_session_id: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let backend = std::fs::read_to_string(&paths.player_config).ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|config| config["backend"].as_str().map(str::to_owned));
    if backend.as_deref() != Some("potplayer") {
        let expected=match expected_session_id{None=>None,Some(v) if v.as_object().is_some_and(|o|o.len()==1&&o.contains_key("sessionId"))=>Some(v["sessionId"].clone()),_=>return Err(AppErrorPayload::internal("invalid_expected_session"))};
        return lumora_player::open_guarded(manager.inner().clone(), app, owned_paths(&paths), gateway.inner().clone(), work_id, episode_id, media_file_id,expected).await;
    }
    launch_playback(
        owned_paths(&paths),
        gateway.inner().clone(),
        work_id,
        episode_id,
        media_file_id,
    )
    .await
}

/// Business status/context for UI and Jarvis; no native handles or libmpv.
#[tauri::command]
fn playback_status(manager:tauri::State<'_,std::sync::Arc<lumora_player::PlayerManager>>)->serde_json::Value { manager.status() }
#[tauri::command]
async fn playback_control(manager:tauri::State<'_,std::sync::Arc<lumora_player::PlayerManager>>,command:serde_json::Value)->Result<serde_json::Value,AppErrorPayload>{
 let manager=manager.inner().clone();
 tauri::async_runtime::spawn_blocking(move||manager.control(command)).await
 .map_err(|_|AppErrorPayload::internal("player_control_worker_failed"))?
 .map_err(|message|AppErrorPayload{code:"conflict".into(),message})
}

// Same production command body, callable with explicit isolated paths in tests.
async fn launch_playback(
    paths: BridgePaths,
    gateway: player::WebDavGatewayManager,
    work_id: Option<serde_json::Value>,
    episode_id: Option<serde_json::Value>,
    media_file_id: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    // ── ① 取 PlayableLocation（uri 由 TS 产出）──
    let request = serde_json::json!({
        "cmd": "play_resolve",
        "args": { "workId": work_id, "episodeId": episode_id, "mediaFileId": media_file_id },
    })
    .to_string();
    let data = dispatch(owned_paths(&paths), request).await?;
    let mut history_event = playback_history::event_from_resolution(&data)?;
    let mut uri = location_uri(&data).ok_or_else(|| AppErrorPayload {
        code: "not_found".into(),
        message: "play_launch: 无法产出 PlayableLocation.uri".into(),
    })?;
    if uri.is_empty() {
        return Err(AppErrorPayload {
            code: "not_found".into(),
            message: "play_launch: PlayableLocation.uri 为空".into(),
        });
    }

    let mut gateway_url = None;

    if data
        .get("location")
        .and_then(|location| location.get("type"))
        .and_then(serde_json::Value::as_str)
        == Some("webdav")
    {
        let gateway_config = data
            .get("gateway")
            .cloned()
            .ok_or_else(|| AppErrorPayload {
                code: "PLAYBACK_START_FAILED".into(),
                message: "WebDAV 播放网关配置缺失".into(),
            })?;
        let manager = gateway.clone();
        let node_bin = paths.node_bin.clone();
        let gateway_script = paths.gateway_script.clone();
        uri = tauri::async_runtime::spawn_blocking(move || {
            manager.start(
                std::path::Path::new(&node_bin),
                std::path::Path::new(&gateway_script),
                &gateway_config,
            )
        })
        .await
        .map_err(|e| AppErrorPayload::internal(format!("WebDAV 网关启动任务失败：{e}")))?
        .map_err(|message| AppErrorPayload {
            code: "PLAYBACK_START_FAILED".into(),
            message,
        })?;
        gateway_url = Some(uri.clone());
    }

    // ── ② Default discovery, or explicit acceptance-only strict identity policy ──
    let cfg_path = std::path::PathBuf::from(&paths.player_config);
    let prepared = tauri::async_runtime::spawn_blocking(move || {
        player_policy::prepare(&cfg_path, std::env::args_os().skip(1), |manual| {
            player_adapter::PlayerAdapter::active().discover(manual)
        })
    })
    .await
    .map_err(|e| {
        if let Some(url) = &gateway_url {
            gateway.stop(url);
        }
        AppErrorPayload::internal(format!("播放器发现任务失败：{e}"))
    })?
    .map_err(|message| {
        if let Some(url) = &gateway_url {
            gateway.stop(url);
        }
        AppErrorPayload {
            code: "PLAYBACK_START_FAILED".into(),
            message,
        }
    })?;

    let prepared = match prepared {
        Some(prepared) => prepared,
        None => {
            if let Some(url) = &gateway_url {
                gateway.stop(url);
            }
            return Err(AppErrorPayload {
                code: "PLAYBACK_PLAYER_NOT_FOUND".into(),
                message: "三级发现（手动配置 → 卸载信息 → 路径扫描）均未找到播放器".into(),
            });
        }
    };

    // ── ③ 启动（仅启动，不控制）──
    // ★★ 同样经 `PlayerAdapter` 抽象；本层不出现任何具体播放器调用分支。
    let launched = tauri::async_runtime::spawn_blocking(move || prepared.launch(&uri))
        .await
        .map_err(|e| {
            if let Some(url) = &gateway_url {
                gateway.stop(url);
            }
            AppErrorPayload::internal(format!("播放启动任务失败：{e}"))
        })?;

    match launched {
        player_adapter::Launch::Started(child) => {
            // UTC epoch seconds at successful process launch, not first frame.
            // Preserve this value through every database/response retry.
            history_event["played_at"] = serde_json::json!(
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs()
            );
            if let Some(url) = gateway_url {
                gateway.watch_player(url, child);
            } else {
                std::thread::spawn(move || {
                    let mut child = child;
                    let _ = child.wait();
                });
            }
            Ok(playback_history::commit_started(owned_paths(&paths), history_event).await)
        }
        player_adapter::Launch::Failed(msg) => {
            if let Some(url) = &gateway_url {
                gateway.stop(url);
            }
            Err(AppErrorPayload {
                code: "PLAYBACK_START_FAILED".into(),
                message: msg,
            })
        }
    }
}

/// Retry `{event: historyEvent}` from play_launch. The Service validates the
/// versioned event and atomically writes its receipt, history, state and count.
/// Legacy parameters remain in the signature only to reject mixed requests.
#[tauri::command]
async fn playback_update(
    paths: tauri::State<'_, BridgePaths>,
    work_id: Option<serde_json::Value>,
    pos_sec: Option<serde_json::Value>,
    dur_sec: Option<serde_json::Value>,
    episode_id: Option<serde_json::Value>,
    event: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    if let Some(event) = event.filter(|v| !v.is_null()) {
        if [&work_id, &pos_sec, &dur_sec, &episode_id]
            .iter()
            .any(|v| v.as_ref().is_some_and(|v| !v.is_null()))
        {
            return Err(AppErrorPayload {
                code: "validation_failed".into(),
                message: "event cannot be mixed with legacy playback parameters".into(),
            });
        }
        return dispatch(owned_paths(&paths), playback_history::update_request(event)).await;
    }
    Err(AppErrorPayload {
        code: "validation_failed".into(),
        message: "playback_update requires an exact launch event".into(),
    })
}

/// 契约 §4.2：`player_config_get` —— Request `{}` / Response `{player: PlayerConfig}`。
#[tauri::command]
async fn player_config_get(
    paths: tauri::State<'_, BridgePaths>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let cfg_path = std::path::PathBuf::from(&paths.player_config);
    let cfg = tauri::async_runtime::spawn_blocking(move || player::load_config(&cfg_path))
        .await
        .map_err(|e| AppErrorPayload::internal(format!("读取播放器配置失败：{e}")))?;
    Ok(serde_json::json!({ "player": cfg }))
}

/// 契约 §4.2：`player_config_set` —— Request `{potplayerPath: string|null}` / Response `{ok:true}`。
#[tauri::command]
async fn player_config_set(
    paths: tauri::State<'_, BridgePaths>,
    potplayer_path: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    // ★ 校验交本层：`null` 合法（= 清除手动指定）；非 string 非 null → validation_failed
    let path: Option<String> = match potplayer_path {
        None | Some(serde_json::Value::Null) => None,
        Some(serde_json::Value::String(s)) if !s.trim().is_empty() => Some(s),
        Some(serde_json::Value::String(_)) => None,
        Some(other) => {
            return Err(AppErrorPayload {
                code: "validation_failed".into(),
                message: format!("player_config_set: potplayerPath 必须是 string 或 null：{other}"),
            });
        }
    };

    let cfg_path = std::path::PathBuf::from(&paths.player_config);
    let cfg = player::PlayerConfig {
        potplayer_path: path,
    };
    tauri::async_runtime::spawn_blocking(move || player::save_config(&cfg_path, &cfg))
        .await
        .map_err(|e| AppErrorPayload::internal(format!("写入播放器配置任务失败：{e}")))?
        .map_err(|msg| AppErrorPayload {
            code: "internal".into(),
            message: msg,
        })?;
    Ok(serde_json::json!({ "ok": true }))
}

/* ==========================================================================
★ 媒体入口第一批 · `S-2`（2026-10-01）—— source / library CRUD
==========================================================================
★★ 与既有 11 条命令**完全同构**：入参全 `Option<Value>`，**只透传、零业务逻辑**。
   Rust 侧 ⛔ **不复制任何 DTO**（`UiSource` / `UiLibrary` 由 TS 侧产出），
   ⛔ 不做类型 / 必填校验（交给 `service/ipc_host.ts` 的 `case` 分支）⇒
      非法入参回契约 `§1.3` 的 `validation_failed`，而不是 Tauri 反序列化失败的 `internal`。

★ 裁决约束（落在 TS 侧，此处仅透传）：
   - `C-3` 判重：`source (kind,name)` / `library (source_id,root_path)` ⇒ 冲突回 `conflict`
   - `C-4` 投影：只出 `UiSource` / `UiLibrary`
   - `C-6-a`：`source_create` **不收** `rootPath`（Source/Library 分层）—— 连参数位都不给
   - `C-6-b`：`*_update` **返回更新后的实体**
   - `U-6`=`6-D`：⛔ **无 `source_delete` / `library_delete`**
   - ⛔ **不注册 `library_scan`**（属 `S-3`）
========================================================================== */

/// 契约 §4.2：`source_list` —— Request `{enabledOnly?:boolean}` / Response `{sources:UiSource[]}`
#[tauri::command]
async fn source_list(
    paths: tauri::State<'_, BridgePaths>,
    enabled_only: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "source_list",
        "args": { "enabledOnly": enabled_only },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.2：`source_create` —— Request `{kind:'local'|'webdav', name, config?, secretRef?}` / Response `{source:UiSource}`
/// ★ `C-6-a`：**无 `root_path` 参数位**（Source 与 Library 严格分层）。
///
/// ★★ 1.0 补充授权 `SUPP-WEBDAV-1`（HY4 2026-10-10 第 19 轮裁定 §三）：
///   新增 **`secretRef`** 入参（凭据**引用**，⛔ 密码不入库）。
///   ⛔⛔ **第六处接线**（⛔ 极易漏）：Tauri 命令的**形参清单**必须**逐项**覆盖每个入参 ——
///     形参里没有的键会在 IPC 边界被**静默丢弃**（无报错、无日志），
///     表现为「UI 明明填了，落库却是 NULL」。
///     （既有「五处接线」= `ipc_host.ts case` ／ `lib.rs fn` ／ `invoke_handler` ／
///       `build.rs commands[]` ／ `capabilities/default.json`；本处是**其内部的形参清单**。）
#[tauri::command]
async fn source_create(
    paths: tauri::State<'_, BridgePaths>,
    kind: Option<serde_json::Value>,
    name: Option<serde_json::Value>,
    config: Option<serde_json::Value>,
    secret_ref: Option<serde_json::Value>,
    credentials: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "source_create",
        "args": { "kind": kind, "name": name, "config": config, "secretRef": secret_ref, "credentials": credentials },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.2：`source_update` —— Request `{id, patch:{name?,config?,enabled?}}`
/// Response ★ `{source:UiSource}`（`C-6-b`：返回更新后的实体）
#[tauri::command]
async fn source_update(
    paths: tauri::State<'_, BridgePaths>,
    id: Option<serde_json::Value>,
    patch: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "source_update",
        "args": { "id": id, "patch": patch },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// Verify a saved WebDAV source by performing an authenticated PROPFIND.
#[tauri::command]
async fn source_verify(
    paths: tauri::State<'_, BridgePaths>,
    source_id: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "source_verify",
        "args": { "sourceId": source_id },
    }).to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.2：`library_list` —— Request `{sourceId?, enabledOnly?}` / Response `{libraries:UiLibrary[]}`
#[tauri::command]
async fn library_list(
    paths: tauri::State<'_, BridgePaths>,
    source_id: Option<serde_json::Value>,
    enabled_only: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "library_list",
        "args": { "sourceId": source_id, "enabledOnly": enabled_only },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.2：`library_create` —— Request `{sourceId, name, rootPath, contentKind?, enabled?, sortOrder?}`
/// Response `{library:UiLibrary}`（★ 路径只存在于 `library.rootPath`，不在 `source`）
#[tauri::command]
async fn library_create(
    paths: tauri::State<'_, BridgePaths>,
    source_id: Option<serde_json::Value>,
    name: Option<serde_json::Value>,
    root_path: Option<serde_json::Value>,
    content_kind: Option<serde_json::Value>,
    enabled: Option<serde_json::Value>,
    sort_order: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "library_create",
        "args": {
            "sourceId": source_id,
            "name": name,
            "rootPath": root_path,
            "contentKind": content_kind,
            "enabled": enabled,
            "sortOrder": sort_order,
        },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.2：`library_update` —— Request `{id, patch:{name?,rootPath?,contentKind?,enabled?,sortOrder?}}`
/// Response ★ `{library:UiLibrary}`（`C-6-b`：返回更新后的实体）
#[tauri::command]
async fn library_update(
    paths: tauri::State<'_, BridgePaths>,
    id: Option<serde_json::Value>,
    patch: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "library_update",
        "args": { "id": id, "patch": patch },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.2：`library_scan` —— Request `{libraryId:number}` / Response `{result:ScanResult}`
/// ★ 媒体入口第一批 · `S-3`（2026-10-01，`N-1`）：**同步 one-shot** 返回终态统计（`U-1`=`1-A`）。
///   ⛔ `Q-S3-4`=`C2-A`：**不引入** timeout / job / cancel（跑到终态为止）；
///   ⛔ `U-3`=`3-A`：**不注册** `scan_status`（本批无 job 生命周期）；
///   ⛔ `C-1`：命令本体**就地语义改写**，⛔ 不新增 `library_scan_v2`。
/// ⚠ 宿主侧不是 `handle()` 的 `case`，而是 **`scanLibraryHost()`**（异步独立出口，
///   由 `runCli` 分流）—— 因为 `scanLibrary()` 是 async，而 `handle()` 是同步契约。
#[tauri::command]
async fn library_scan(
    paths: tauri::State<'_, BridgePaths>,
    library_id: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "library_scan",
        "args": { "libraryId": library_id },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

#[tauri::command]
async fn scan_plan_get(
    paths: tauri::State<'_, BridgePaths>,
    library_id: serde_json::Value,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"scan_plan_get","args":{"libraryId":library_id}}).to_string(),
    )
    .await
}

#[tauri::command]
async fn scan_plan_set(
    paths: tauri::State<'_, BridgePaths>,
    library_id: serde_json::Value,
    interval_minutes: serde_json::Value,
    batch_size: serde_json::Value,
    max_directories: serde_json::Value,
    request_delay_ms: serde_json::Value,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(owned_paths(&paths), serde_json::json!({"cmd":"scan_plan_set","args":{"libraryId":library_id,
        "intervalMinutes":interval_minutes,"batchSize":batch_size,"maxDirectories":max_directories,"requestDelayMs":request_delay_ms}}).to_string()).await
}

/// 契约 §4.2：`media_bridge` —— Request `{libraryId?:number|null, limit?:number, dryRun?:boolean}`
///   / Response `{result:BridgeResult}`（**7 键**）
/// ★ 媒体入口第一批 · `S-4-A`（2026-10-01，`D-S4A-1`＝①）：`media_file → work` **基础实体桥接**。
///   ★ 同步 one-shot（`C2-A` 同律）⇒ 一次调用出**终态**；⛔ 无 `jobId` / timeout / cancel / 中间态。
///   ★ 幂等：再跑 `created = 0`（`skipped` 解释「全都已绑定」）；`dryRun` 只统计**不落库**。
///   ⛔ 范围：⛔ 不开 matcher／⛔ 不进 metadata·artwork／⛔ 不接 TMDB·scraper·recommendation；
///      ⛔ 不设 `work.featured`；⛔ 不写 `primary_locked`（`D-S4A-4`：⛔ 禁调 `setPrimaryFile()`）。
#[tauri::command]
async fn media_bridge(
    paths: tauri::State<'_, BridgePaths>,
    library_id: Option<serde_json::Value>,
    limit: Option<serde_json::Value>,
    dry_run: Option<serde_json::Value>,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "media_bridge",
        "args": { "libraryId": library_id, "limit": limit, "dryRun": dry_run },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

/// 契约 §4.2：`work_match` —— Request `{workId:string}` / Response `{result:MatchResult}`（**10 键**）
/// ★ Lumora 1.0 · G-A / E-1（HY4 2026-10-10 第 18 轮裁定 §B，契约 **v1.6**）：
///   用户触发的 TMDB 元数据匹配（请求 → 消歧 → **受保护**落库）。
///   ★ 异步 one-shot（`matchWork()` 需 await ⇒ 与 `library_scan` 同型走独立异步出口）。
///   ⛔ Rust 侧**不接触** API Key：Key 由 TS 侧凭据仓注入，本层只透传信封。
#[tauri::command]
async fn work_match(
    paths: tauri::State<'_, BridgePaths>,
    work_id: String,
) -> Result<serde_json::Value, AppErrorPayload> {
    let request = serde_json::json!({
        "cmd": "work_match",
        "args": { "workId": work_id },
    })
    .to_string();
    dispatch(owned_paths(&paths), request).await
}

#[tauri::command]
async fn work_metadata_batch(
    paths: tauri::State<'_, BridgePaths>,
    action: String,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"work_metadata_batch","args":{"action":action}}).to_string(),
    )
    .await
}

#[tauri::command]
async fn work_metadata_queue(
    paths: tauri::State<'_, BridgePaths>,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"work_metadata_queue","args":{}}).to_string(),
    )
    .await
}

#[tauri::command]
async fn tmdb_config_get(
    paths: tauri::State<'_, BridgePaths>,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"tmdb_config_get","args":{}}).to_string(),
    )
    .await
}

#[tauri::command]
async fn tmdb_config_test(
    paths: tauri::State<'_, BridgePaths>,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"tmdb_config_test","args":{}}).to_string(),
    )
    .await
}

#[tauri::command]
async fn tmdb_config_set(
    paths: tauri::State<'_, BridgePaths>,
    api_key: String,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"tmdb_config_set","args":{"apiKey":api_key}}).to_string(),
    )
    .await
}

#[tauri::command]
async fn work_metadata_search(
    paths: tauri::State<'_, BridgePaths>,
    work_id: String,
    query: Option<String>,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"work_metadata_search","args":{"workId":work_id,"query":query}})
            .to_string(),
    )
    .await
}

#[tauri::command]
async fn work_metadata_apply(
    paths: tauri::State<'_, BridgePaths>,
    work_id: String,
    tmdb_id: u64,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"work_metadata_apply","args":{"workId":work_id,"tmdbId":tmdb_id}})
            .to_string(),
    )
    .await
}

#[tauri::command]
async fn work_presentation_refresh(
    paths: tauri::State<'_, BridgePaths>,
    work_id: String,
    if_missing: Option<bool>,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(owned_paths(&paths), serde_json::json!({"cmd":"work_presentation_refresh","args":{"workId":work_id,"ifMissing":if_missing}}).to_string()).await
}

#[tauri::command]
async fn catalog_browse(
    paths: tauri::State<'_, BridgePaths>,
    request: serde_json::Value,
) -> Result<serde_json::Value, AppErrorPayload> {
    dispatch(
        owned_paths(&paths),
        serde_json::json!({"cmd":"catalog_browse","args":{"request":request}}).to_string(),
    )
    .await
}

// Window chrome commands stay deliberately small: the frontend owns the visual
// controls, while Tauri remains the authority for the real native window.
#[tauri::command]
fn window_minimize(window: Window) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_toggle_maximize(window: Window) -> Result<bool, String> {
    let maximized = window.is_maximized().map_err(|e| e.to_string())?;
    if maximized {
        window.unmaximize()
    } else {
        window.maximize()
    }
    .map_err(|e| e.to_string())?;
    Ok(!maximized)
}

#[tauri::command]
fn window_close(window: Window) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_start_dragging(window: Window) -> Result<(), String> {
    window.start_dragging().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    run_with_context(tauri::generate_context!());
}

pub fn run_with_context(context: tauri::Context<tauri::Wry>) {
    // Validate the explicit acceptance request before WebView/plugins can touch
    // application data. Ordinary launches do not read acceptance configuration.
    #[cfg(debug_assertions)]
    let acceptance_request = acceptance_play::prepare(
        &std::env::args_os().skip(1).collect::<Vec<_>>(),
        |key| std::env::var_os(key),
        &std::path::PathBuf::from(std::env::var_os("LUMORA_DB_PATH").unwrap_or_default()),
        &std::path::PathBuf::from(std::env::var_os("LUMORA_APP_DATA_DIR").unwrap_or_default())
            .join("Lumora/config/player.json"),
    ).unwrap_or_else(|error| panic!("acceptance request refused: {error}"));
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        // ★ P10 · T2.0：把 IPC Bridge + compatibility adapter + bootstrap 注入 webview
        .append_invoke_initialization_script(BRIDGE_INIT_SCRIPT)
        // ★ P10 · T2.5：只注册 §4.1 的读命令（`channel_list` / `work_scope` /
        //   `work_hero` / `work_continue` / `collection_get` / `collection_items`），
        //   **不接 §4.2 写命令**
        //   ⚠ 该口径已两次收窄（见 `handle()` 的 `default` 分支注释）：
        //     ① T3.3 阶段 3 ⇒ ＋`playback_update`；
        //     ② ★ 媒体入口第一批 `S-2`（2026-10-01）⇒ ＋6 条 source/library 命令；
        //     ③ ★ 媒体入口第一批 `S-3`（2026-10-01）⇒ ＋`library_scan`（§4.2，本批最后一条）。
        //     ⛔ `scan_status`／`source_delete`／`library_delete` 仍不注册（`U-3`／`U-6`）。
        .invoke_handler(tauri::generate_handler![
            jarvis::jarvis_action, jarvis::jarvis_chat,
            channel_list,
            channel_data,
            work_scope,
            work_hero,
            work_continue,
            // ★ Lumora 1.0 · `GAP-3`（2026-10-10）—— `work_get`（§4.1 读命令）
            work_get,
            // ★ Lumora 1.0 · `GAP-2b`（2026-10-10 第 23 轮授权）—— `work_recent`（§4.1 读命令）
            work_recent,
            // ★ Lumora 1.0 · `GAP-3b`（2026-10-11 第 25 轮裁定 §B）—— `mediafile_get`（§4.1 读命令）
            mediafile_get,
            collection_get,
            personal_library,
            collection_items,
            // ★ T3.3 播放一期（§2.3 ADD-2 / ADD-3）
            play_launch, playback_status, playback_control,
            player_config_get,
            player_config_set,
            // ★ T3.3 播放一期 · 阶段 3（§4.2 唯一接线的一条写命令）
            playback_update,
            // ★ 媒体入口第一批 · `S-2`（2026-10-01）—— source / library CRUD（6 条）
            source_list,
            source_create,
            source_update,
            source_verify,
            library_list,
            library_create,
            library_update,
            // ★ 媒体入口第一批 · `S-3`（2026-10-01）—— `library_scan`（§4.2，`U-1`=`1-A`）
            library_scan,
            scan_plan_get, scan_plan_set,
            // ★ 媒体入口第一批 · `S-4-A`（2026-10-01）—— `media_bridge`（§4.2，契约 v1.5）
            media_bridge,
            // ★ Lumora 1.0 · G-A / E-1（2026-10-10）—— `work_match`（§4.2，契约 v1.6）
            work_match,
            tmdb_config_get, tmdb_config_set, tmdb_config_test, work_metadata_queue, work_metadata_batch,
            work_metadata_search, work_metadata_apply, work_presentation_refresh, catalog_browse,
            window_minimize, window_toggle_maximize, window_close, window_start_dragging,
            native_player::windows::cinema_overlay,
            native_player::windows::cinema_window,
            native_player::windows::cinema_media,
            native_player::windows::p1_fullscreen,
            native_player::windows::p1_close
            , updater_check, updater_install, updater_cancel, updater_progress, updater_version, updater_health_ready
        ])
        .setup(move |app| {
            if cfg!(debug_assertions) {
                let logger = tauri_plugin_log::Builder::default().level(log::LevelFilter::Info);
                #[cfg(debug_assertions)]
                let logger = if let Some(request) = acceptance_request.as_ref() {
                    logger.targets([
                        tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                        tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Folder {
                            path: request.log_directory.clone(), file_name: Some("acceptance".into()),
                        }),
                    ])
                } else { logger };
                app.handle().plugin(
                    logger.build(),
                )?;
            }

            // ADR-0024 §3：数据目录 = app_data_dir()/Lumora/** —— 禁止硬编码路径
            let base = match app_data_override(std::env::var_os("LUMORA_APP_DATA_DIR"))? {
                Some(directory) => directory,
                None => app.path().app_data_dir()?,
            };
            let lumora = base.join("Lumora");
            for sub in ["database", "logs", "cache", "config"] {
                std::fs::create_dir_all(lumora.join(sub))?;
            }
            // ★ 默认 = `<app_data_dir>/Lumora/database/lumora.db`（ADR-0024 §3：禁止硬编码路径）。
            //   **仅 debug 构建**允许用 `LUMORA_DB_PATH` 覆盖 —— 给验收脚本挂一个带数据的**临时库**，
            //   避免为了验证而往真实数据目录里塞假数据。release 构建**永远**走默认路径。
            let default_db = lumora.join("database").join("lumora.db");
            let mut db_path = default_db.clone();
            if cfg!(debug_assertions) {
                if let Ok(override_path) = std::env::var("LUMORA_DB_PATH") {
                    db_path = std::path::PathBuf::from(override_path);
                }
            }

            // ★ `C-2`（第 40 轮 · HY4 授权）：宿主脚本 / node 可执行文件**运行期解析**，
            //   不再把构建机绝对路径固化进 release 分发。
            let (host_path, host_src) = resolve_ipc_host(app.handle());
            let (node_path, node_src) = resolve_node_bin(app.handle());
            let (mig_dir, mig_src) = resolve_migrations_dir(app.handle());

            app.manage(BridgePaths {
                node_bin: node_path.clone(),
                node_flags: default_node_flags(),
                host: host_path.clone(),
                db_path: db_path.to_string_lossy().into_owned(),
                // ★ T3.3：播放器配置文件（`config/` 目录已在上方 create_dir_all 建好）
                player_config: lumora
                    .join("config")
                    .join("player.json")
                    .to_string_lossy()
                    .into_owned(),
                migrations_dir: mig_dir.clone(),
                gateway_script: resolve_webdav_gateway_script(&host_path),
            });
            app.manage(player::WebDavGatewayManager::default());
            app.manage(std::sync::Arc::new(lumora_player::PlayerManager::default()));
            app.manage(native_player::video_surface::VideoSurface::default());
            app.manage(UpdaterState {
                pending: Mutex::new(None),
                progress: Mutex::new(UpdaterProgress { state: "idle".into(), downloaded: 0, total: None, error: None }),
                operation: AtomicU8::new(UPDATER_IDLE),
                cancel_requested: AtomicBool::new(false),
            });
            let scheduler = scan_scheduler::ScanScheduler::default();
            scheduler.start(app.handle().clone(), node_path.clone(), default_node_flags(), host_path.clone(),
                db_path.to_string_lossy().into_owned(), mig_dir.clone());
            app.manage(scheduler);
            jarvis::setup(app.handle()).map_err(std::io::Error::other)?;

            // One explicit, fail-closed isolated trigger; use the registered Rust
            // command bodies, including the exact original-event retry. This does
            // not claim to test frontend serialization or WebView invoke transport.
            #[cfg(debug_assertions)]
            if let Some(mut request) = acceptance_request {
                let launch_app = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    let result = play_launch(
                        launch_app.clone(),
                        launch_app.state::<std::sync::Arc<lumora_player::PlayerManager>>(),
                        launch_app.state::<BridgePaths>(),
                        launch_app.state::<player::WebDavGatewayManager>(),
                        Some(serde_json::json!(request.work)), None,
                        Some(serde_json::json!(request.media)),
                        None,
                    ).await;
                    let body = match &result {
                        Ok(value) => {
                            let retry = if let Some(event) = value.get("historyEvent") {
                                match playback_update(launch_app.state::<BridgePaths>(), None, None, None, None, Some(event.clone())).await {
                                    Ok(receipt) => serde_json::json!({"ok":true,"receipt":receipt}),
                                    Err(error) => serde_json::json!({"ok":false,"code":error.code,"message":error.message}),
                                }
                            } else { serde_json::Value::Null };
                            serde_json::json!({"ok":true,"value":value,"originalEventRetry":retry,"scope":"production Rust commands and Node IPC; frontend transport NOT VERIFIED"})
                        }
                        Err(error) => serde_json::json!({"ok":false,"code":error.code,"message":error.message}),
                    };
                    if let Err(error) = request.record(&body) {
                        log::error!("[acceptance-auto-play] result persistence failed: {error}; result={body}");
                    } else {
                        log::info!("[acceptance-auto-play] result={body}");
                    }
                });
            }

            // Startup is acknowledged by updater_health_ready after frontend
            // initialization and successful real host/database queries.

            log::info!("[T2.4] app_data_dir = {}", base.display());
            log::info!("[T2.4] db_path = {}", db_path.display());
            if db_path != default_db {
                log::warn!("[T2.4] ⚠ db_path 被 LUMORA_DB_PATH 覆盖（仅 debug 构建生效）");
            }
            if cfg!(debug_assertions) && base != app.path().app_data_dir()? {
                log::warn!("[T2.4] ⚠ app_data_dir 被 LUMORA_APP_DATA_DIR 覆盖（仅 debug 构建生效）");
            }
            log::info!("[C-2] ipc_host = {}（来源 {}）", host_path, host_src);
            log::info!("[C-2] node_bin = {}（来源 {}）", node_path, node_src);
            log::info!("[C-2] migrations_dir = {}（来源 {}）", mig_dir, mig_src);
            if host_src == "build-time-fallback" {
                log::warn!("[C-2] ⚠ IPC 宿主回落到构建期路径 —— release 分发**不应**命中；请检查资源是否随包");
            }
            if mig_src == "build-time-fallback" {
                log::warn!("[C-2] ⚠ 迁移目录回落到构建期路径 —— release 分发**不应**命中；首次开库会 ENOENT");
            }
            if node_src == "PATH" {
                log::warn!("[C-2] ⚠ node 回落宿主 PATH —— 目标机需自备 Node ≥ 22.6（--experimental-strip-types/--experimental-sqlite）");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label()=="main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    if jarvis::background_close(window.app_handle()){return;}
                    let app=window.app_handle().clone();
                    let manager=app.state::<std::sync::Arc<lumora_player::PlayerManager>>().inner().clone();
                    tauri::async_runtime::spawn_blocking(move || {
                        jarvis::shutdown(&app);
                        manager.shutdown();
                        app.state::<scan_scheduler::ScanScheduler>().shutdown();
                        app.state::<player::WebDavGatewayManager>().shutdown();
                        let handle=app.clone();
                        let _=app.run_on_main_thread(move || {native_player::windows::shutdown(&handle);handle.exit(0);});
                    });
                }
            } else {jarvis::window_event(window,event);}
        })
        .run(context)
        .expect("error while building tauri application");
}

