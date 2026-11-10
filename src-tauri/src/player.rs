//! MyCinema · 播放一期（T3.3）—— **PotPlayer 具体实现**（Rust 侧）
//!
//! 定位（授权 `§4.3` 唯一允许路径）：
//!   `Rust（新增命令 play_launch） ← 启动在 Rust（JS/webview 无法起进程）`
//!     `→ PlayerAdapter（`player_adapter.rs` 抽象）→ **PotPlayerAdapter（本文件）** → PotPlayer 进程`
//!
//! ★★ **本文件 = `PlayerAdapter` 的「一期唯一实现」**（`SCOPE_DECISION §3.1`）。
//!   ⛔ **调用方（`lib.rs`）不得直接使用本文件的播放器函数** —— 一律经 `player_adapter.rs`。
//!   本文件的存在是为「抽象」提供落地，**不是**业务路径。
//!
//! ★★ 边界（授权 `§3.2` / `§4.3`）：
//!   - ⛔ Rust **不得**自己拼 `uri`、不得自己读 `source`/`library` 表、不得回查 DB 拿路径
//!     → `uri` 由 TS 侧（`service/playback_location.ts`）产出，经 IPC 传进来；本文件仅将本地
//!       `file://` URI 转为 PotPlayer 在 Windows 上需要的原生路径。
//!   - ⛔ 不内嵌播放器（`N-3`）；⛔ 不改 `Cargo.toml` 依赖（`Q-B3` = `std::process::Command`）
//!   - ⛔ 不引入 sqlite / DB 访问（`X-2`）
//!   - 配置文件落点遵循 `ADR-0024 §3`：`app_data_dir()/Lumora/config/**`，⛔ 禁止硬编码
//!
//! ★★ 三级发现（`T-1`：手动 → 卸载信息 → 路径扫描）：
//!   ① **手动配置**（`player.json` 的 `potplayer_path`）—— **优先级最高**
//!   ② **卸载信息**（注册表 `HKLM\SOFTWARE\...\Uninstall\*` 的 `InstallLocation`）
//!   ③ **路径扫描**（已知常见安装目录）
//!
//! ★ 一期只支持 PotPlayer（`IPC-8` / `Q-B11`）。

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, mpsc};
use std::time::Duration;

use crate::player_adapter::{Discover, Launch};

/// PotPlayer 主程序文件名（64 位优先）
const POT_EXE_64: &str = "PotPlayerMini64.exe";
const POT_EXE_32: &str = "PotPlayerMini.exe";

/// Owns WebDAV streams until their player exits or Lumora closes.
#[derive(Clone, Default)]
pub struct WebDavGatewayManager {
    children: Arc<Mutex<Vec<(String, Child)>>>,
}

impl WebDavGatewayManager {
    pub fn shutdown(&self) {
        if let Ok(mut children) = self.children.lock() {
            for (_, child) in children.iter_mut() {
                let _ = child.kill();
                let _ = child.wait();
            }
            children.clear();
        }
    }

    /// Release only the stream belonging to the player session that has ended.
    pub fn stop(&self, url: &str) {
        if let Ok(mut children) = self.children.lock() {
            if let Some(index) = children.iter().position(|(address, _)| address == url) {
                let (_, mut child) = children.swap_remove(index);
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }

    pub fn watch_player(&self, url: String, mut player: Child) {
        let manager = self.clone();
        std::thread::spawn(move || {
            let _ = player.wait();
            manager.stop(&url);
        });
    }

    pub fn start(
        &self,
        node: &Path,
        script: &Path,
        config: &serde_json::Value,
    ) -> Result<String, String> {
        if !script.is_file() {
            return Err("WebDAV 播放网关文件缺失".into());
        }

        let mut command = Command::new(node);
        command
            .arg(script)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }

        let mut child = command
            .spawn()
            .map_err(|_| "无法启动 WebDAV 播放网关".to_string())?;

        let result = (|| {
            let input =
                serde_json::to_vec(config).map_err(|_| "WebDAV 播放网关配置无效".to_string())?;
            let mut stdin = child
                .stdin
                .take()
                .ok_or_else(|| "WebDAV 播放网关 stdin 不可用".to_string())?;
            stdin
                .write_all(&input)
                .map_err(|_| "WebDAV 播放网关配置发送失败".to_string())?;
            drop(stdin);

            let stdout = child
                .stdout
                .take()
                .ok_or_else(|| "WebDAV 播放网关 stdout 不可用".to_string())?;
            let (tx, rx) = mpsc::channel();
            std::thread::spawn(move || {
                let mut line = String::new();
                let result = BufReader::new(stdout).read_line(&mut line).map(|_| line);
                let _ = tx.send(result);
            });
            let line = rx
                .recv_timeout(Duration::from_secs(12))
                .map_err(|_| "WebDAV 播放网关启动超时".to_string())?
                .map_err(|_| "WebDAV 播放网关未能就绪".to_string())?;
            let ready: serde_json::Value = serde_json::from_str(line.trim())
                .map_err(|_| "WebDAV 播放网关返回无效地址".to_string())?;
            let url = ready
                .get("url")
                .and_then(serde_json::Value::as_str)
                .filter(|url| url.starts_with("http://127.0.0.1:"))
                .ok_or_else(|| "WebDAV 播放网关未绑定本机回环地址".to_string())?;
            Ok(url.to_string())
        })();

        match result {
            Ok(url) => {
                if let Ok(mut children) = self.children.lock() {
                    children.retain_mut(|(_, child)| {
                        child
                            .try_wait()
                            .map(|status| status.is_none())
                            .unwrap_or(true)
                    });
                    children.push((url.clone(), child));
                } else {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("WebDAV 播放网关状态不可用".into());
                }
                Ok(url)
            }
            Err(message) => {
                let _ = child.kill();
                let _ = child.wait();
                Err(message)
            }
        }
    }
}

impl Drop for WebDavGatewayManager {
    fn drop(&mut self) {
        if Arc::strong_count(&self.children) != 1 {
            return;
        }
        self.shutdown();
    }
}

/// 路径扫描的**已知安装目录**（三级发现的第 ③ 级）
const KNOWN_DIRS: &[&str] = &[
    "C:\\Program Files\\DAUM\\PotPlayer",
    "C:\\Program Files (x86)\\DAUM\\PotPlayer",
    "C:\\Program Files\\PotPlayer",
    "C:\\Program Files (x86)\\PotPlayer",
];

/* ------------------------------------------------------ 一期唯一实现 */

/// **`PlayerAdapter` 的 PotPlayer 实现**（`SCOPE_DECISION §3.1`：一期唯一）。
///
/// ★ 本类型**不导出**给业务层使用 —— 业务层只认 `player_adapter::PlayerAdapter`。
///   仅 `player_adapter.rs` 引用它（作为抽象背后的具体实现）。
pub struct PotPlayerAdapter;

impl PotPlayerAdapter {
    /// 一期实现的稳定标识（写 `playback_state.player` 用；授权 `§2.4`，阶段 4 消费）。
    #[allow(dead_code)]
    pub const ID: &'static str = "potplayer";

    /* ---------------------------------------------------- ① 发现 */

    /// 三级发现（① 手动 → ② 卸载信息 → ③ 路径扫描）。
    pub fn discover(manual: Option<&Path>) -> Discover {
        Self::discover_with_parts(manual, KNOWN_DIRS, true)
    }

    /// **发现的可注入版本** —— 供单元测试复现「三级全失败」等分支。
    ///
    /// ★ `dirs` = 第 ③ 级的候选目录集；`use_registry` = 是否走第 ② 级。
    /// ⛔ 生产路径（`discover`）恒传真实常量 ⇒ **行为零变化**；
    ///   本方法的存在只为让 `PLAYBACK_PLAYER_NOT_FOUND` 的判定分支**可被测试**。
    pub fn discover_with_parts(
        manual: Option<&Path>,
        dirs: &[&str],
        use_registry: bool,
    ) -> Discover {
        // ① 手动配置 —— 优先级最高（`V-2`）
        //
        // ⛔ 配置指向不存在的路径时**不回落**到更低级别去"猜"：真实语义是"用户指定了就用它"，
        //   若它不存在 ⇒ 视为**配置无效**，继续走 ②→③。
        if let Some(p) = manual {
            if exe_ok(p) {
                return Discover::Found {
                    path: p.to_path_buf(),
                    via: "manual",
                };
            }
        }
        // ② 卸载信息
        if use_registry {
            if let Some(p) = discover_registry() {
                return Discover::Found {
                    path: p,
                    via: "registry",
                };
            }
        }
        // ③ 路径扫描
        if let Some(p) = discover_scan_in(dirs) {
            return Discover::Found {
                path: p,
                via: "scan",
            };
        }
        Discover::NotFound
    }

    /* ---------------------------------------------------- ② 启动 */

    /// 用 PotPlayer 打开 `uri`（**仅启动，不控制** —— `T-1`）。
    ///
    /// ★ `uri` 由 TS 侧产出（授权 `IPC-1`）；本函数不查询或重新定位资源，只归一化本地文件 URI。
    /// ★ `std::process::Command`（`Q-B3`）；用 `spawn` 而非 `output` —— 播放器是**长驻进程**，
    ///   等它退出会把宿主拖死。
    pub fn launch(exe: &Path, uri: &str) -> Launch {
        let args = match Self::launch_args(uri) {
            Ok(args) => args,
            Err(message) => return Launch::Failed(message),
        };
        Self::launch_with_args(exe, &args)
    }

    /// Share the exact argv between the default launcher and strict audit records.
    pub(crate) fn launch_args(uri: &str) -> Result<Vec<String>, String> {
        let target = match local_file_uri_to_path(uri) {
            Ok(Some(path)) => path,
            Ok(None) => uri.to_string(),
            Err(()) => return Err("本地媒体 URI 格式无效".into()),
        };
        Ok(vec![target, "/new".into()])
    }

    pub(crate) fn launch_with_args(exe: &Path, args: &[String]) -> Launch {
        match Command::new(exe).args(args).spawn() {
            Ok(child) => Launch::Started(child),
            Err(e) => Launch::Failed(format!("无法启动 PotPlayer（{}）：{e}", exe.display())),
        }
    }
}

/// PotPlayer 在 Windows 上要求本地文件使用原生路径；`file://` URI 会打开空播放器。
/// HTTP(S) URI 原样返回，保证 WebDAV 地址仍作为 URL 传给播放器。
fn local_file_uri_to_path(uri: &str) -> Result<Option<String>, ()> {
    let Some(rest) = uri.strip_prefix("file://") else {
        return Ok(None);
    };

    let (host, encoded_path) = if rest.starts_with('/') {
        ("", rest)
    } else {
        let separator = rest.find('/').ok_or(())?;
        (&rest[..separator], &rest[separator..])
    };
    let host = if host.eq_ignore_ascii_case("localhost") {
        ""
    } else {
        host
    };
    let decoded = percent_decode_path(encoded_path)?;
    let local_path = if host.is_empty() {
        let path = decoded
            .strip_prefix('/')
            .filter(|p| {
                let bytes = p.as_bytes();
                bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':'
            })
            .unwrap_or(&decoded);
        path.replace('/', "\\")
    } else {
        format!(
            "\\\\{}\\{}",
            host,
            decoded.trim_start_matches('/').replace('/', "\\")
        )
    };
    Ok(Some(local_path))
}

fn percent_decode_path(encoded: &str) -> Result<String, ()> {
    let bytes = encoded.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = bytes.get(i + 1..i + 3).ok_or(())?;
            let value = std::str::from_utf8(hex).map_err(|_| ())?;
            decoded.push(u8::from_str_radix(value, 16).map_err(|_| ())?);
            i += 3;
        } else {
            decoded.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(decoded).map_err(|_| ())
}

/* ------------------------------------------------------ 发现内部实现 */

/// 从「一个候选 exe 路径」判定是否可用（**存在即可**，⛔ 不执行）。
fn exe_ok(p: &Path) -> bool {
    p.is_file()
}

/// 在一个目录里找 PotPlayer 主程序（64 位优先）。
fn exe_in_dir(dir: &Path) -> Option<PathBuf> {
    for name in [POT_EXE_64, POT_EXE_32] {
        let p = dir.join(name);
        if exe_ok(&p) {
            return Some(p);
        }
    }
    None
}

/// **② 卸载信息**：查注册表 Uninstall 项里的 `InstallLocation` / `DisplayIcon`。
///
/// ⚠ 这是**只读**查询：用 `reg.exe query` 而非新增 winreg 依赖（`Q-B3`：⛔ 不改 `Cargo.toml`）。
#[cfg(windows)]
fn discover_registry() -> Option<PathBuf> {
    for root in [
        "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
        "HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
    ] {
        let out = Command::new("reg")
            .args(["query", root, "/s", "/f", "PotPlayer"])
            .output()
            .ok()?;
        let text = String::from_utf8_lossy(&out.stdout);
        // 在同一段块里找 InstallLocation（`reg query /s /f` 会给出键 + 值）
        for line in text.lines() {
            let l = line.trim();
            if let Some(rest) = l.strip_prefix("InstallLocation") {
                if let Some(v) = rest.split("REG_SZ").nth(1) {
                    let dir = PathBuf::from(v.trim());
                    if let Some(exe) = exe_in_dir(&dir) {
                        return Some(exe);
                    }
                }
            }
            // DisplayIcon 形如 `C:\...\PotPlayerMini64.exe,0`
            if l.starts_with("DisplayIcon") {
                if let Some(v) = l.split("REG_SZ").nth(1) {
                    let raw = v.trim().trim_matches('"');
                    let exe = raw.split(',').next().unwrap_or(raw);
                    let p = PathBuf::from(exe);
                    if exe_ok(&p) {
                        return Some(p);
                    }
                }
            }
        }
    }
    None
}

#[cfg(not(windows))]
fn discover_registry() -> Option<PathBuf> {
    None
}

/// **③ 路径扫描**：已知安装目录。
fn discover_scan() -> Option<PathBuf> {
    discover_scan_in(KNOWN_DIRS)
}

/// **③ 路径扫描**（可注入目录集）—— 见 `discover_with_parts`。
fn discover_scan_in(dirs: &[&str]) -> Option<PathBuf> {
    for d in dirs {
        if let Some(p) = exe_in_dir(Path::new(d)) {
            return Some(p);
        }
    }
    None
}

/* ------------------------------------------------------ 配置 */

/// 播放器配置（`player.json` 的读投影；对应契约 `PlayerConfig`）。
///
/// ⛔ 一期**仅一项**（`ADD-3` / `C-4`）：⛔ 不建 Settings Framework。
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct PlayerConfig {
    /// 用户**手动指定**的 PotPlayer 可执行文件路径；未指定 → `null`
    #[serde(rename = "potplayerPath", default)]
    pub potplayer_path: Option<String>,
}

/// 读取配置文件（不存在 / 解析失败 ⇒ 默认值，⛔ 不报错）。
///
/// ★ 路径由**调用方**（`lib.rs`，已按 `ADR-0024 §3` 解析 `app_data_dir`）注入，⛔ 本文件不硬编码。
pub fn load_config(config_path: &Path) -> PlayerConfig {
    match std::fs::read_to_string(config_path) {
        Ok(s) => serde_json::from_str(&s).unwrap_or_default(),
        Err(_) => PlayerConfig::default(),
    }
}

/// 写配置文件（⛔ **落文件，不落 DB** —— `C-4` / `X-2`）。
pub fn save_config(config_path: &Path, cfg: &PlayerConfig) -> Result<(), String> {
    if let Some(parent) = config_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("无法创建配置目录：{e}"))?;
    }
    let mut document = std::fs::read_to_string(config_path).ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .filter(serde_json::Value::is_object).unwrap_or_else(|| serde_json::json!({}));
    document["potplayerPath"] = serde_json::json!(cfg.potplayer_path);
    let body = serde_json::to_string_pretty(&document).map_err(|e| format!("配置序列化失败：{e}"))?;
    std::fs::write(config_path, body).map_err(|e| format!("写入配置失败：{e}"))
}

/* ------------------------------------------------------ 单元测试 */

#[cfg(test)]
mod tests {
    use super::*;

    /// ★ 三级发现第 ① 级：手动配置命中 ⇒ `via = "manual"`（`V-2` 的机制面）。
    #[test]
    fn manual_hit_takes_priority() {
        let exe = std::env::current_exe().expect("current_exe");
        match PotPlayerAdapter::discover(Some(&exe)) {
            Discover::Found { via, .. } => assert_eq!(via, "manual"),
            Discover::NotFound => panic!("手动配置指向真实存在的文件，应命中"),
        }
    }

    /// ★ 手动配置指向**不存在**路径 ⇒ **不**回落"猜"到 manual，而是走 ②③（`V-2` 语义）。
    #[test]
    fn manual_miss_falls_through_not_manual() {
        let bogus = Path::new("Z:\\no\\such\\PotPlayerMini64.exe");
        match PotPlayerAdapter::discover(Some(bogus)) {
            Discover::Found { via, .. } => assert_ne!(via, "manual", "不存在的配置不得回 manual"),
            Discover::NotFound => {} // 本机无 PotPlayer 时也合法
        }
    }

    /// ★ 路径扫描可发现本机真实 PotPlayer（`V-1` 的机制面）；缺失环境不失败。
    #[test]
    fn scan_can_find_real_potplayer() {
        let found = discover_scan();
        if let Some(p) = found {
            assert!(p.is_file(), "扫描结果必须是真实文件：{}", p.display());
            let name = p.file_name().unwrap().to_string_lossy().to_string();
            assert!(
                name == POT_EXE_64 || name == POT_EXE_32,
                "文件名不合 PotPlayer 主程序：{name}"
            );
        }
    }

    /// ★ 启动失败路径：指向不存在的 exe ⇒ `Launch::Failed`（**不 panic**）。
    #[test]
    fn launch_bogus_exe_reports_failed() {
        let bogus = Path::new("Z:\\no\\such\\PotPlayerMini64.exe");
        match PotPlayerAdapter::launch(bogus, "file:///C:/x.mp4") {
            Launch::Failed(_) => {}
            Launch::Started(_) => panic!("不存在的 exe 不应启动成功"),
        }
    }

    #[test]
    fn local_file_uri_decodes_windows_path_without_losing_unicode_or_special_chars() {
        let uri = "file:///C:/Users/USER/Videos/%E6%B5%8B%E8%AF%95%20%E8%A7%86%E9%A2%91/%E6%A0%B7%E4%BE%8B%E5%BD%B1%E7%89%87/It%27s%20My%20Time%20%23%3F.mp4";
        assert_eq!(
            local_file_uri_to_path(uri).unwrap().as_deref(),
            Some("C:\\Users\\USER\\Videos\\测试 视频\\样例影片\\It's My Time #?.mp4"),
        );
    }

    #[test]
    fn remote_media_url_is_passed_through_unchanged() {
        let uri = "https://127.0.0.1:5244/dav/%E9%AD%94%E6%96%B9%20%E5%B0%8F%E5%A7%90.mp4";
        assert_eq!(local_file_uri_to_path(uri).unwrap(), None);
    }

    #[test]
    fn unc_file_uri_keeps_server_and_share_as_windows_path() {
        assert_eq!(
            local_file_uri_to_path(
                "file://media-server/share/%E9%AD%94%E6%96%B9%20%E5%B0%8F%E5%A7%90.mp4"
            )
            .unwrap()
            .as_deref(),
            Some("\\\\media-server\\share\\魔方 小姐.mp4"),
        );
    }

    #[test]
    fn malformed_local_file_uri_is_rejected() {
        assert!(local_file_uri_to_path("file://C:").is_err());
    }

    #[test]
    fn webdav_gateway_starts_on_loopback_and_is_owned_by_manager() {
        if Command::new("node").arg("--version").output().is_err() {
            return;
        }
        let script = Path::new(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../service/webdav_gateway.mjs"
        ));
        let manager = WebDavGatewayManager::default();
        let config = serde_json::json!({ "url": "http://127.0.0.1:1/media.mp4" });
        let url = manager
            .start(Path::new("node"), script, &config)
            .expect("gateway should start");
        assert!(
            url.starts_with("http://127.0.0.1:"),
            "gateway must bind loopback only"
        );
        manager.shutdown();
        assert!(manager.children.lock().unwrap().is_empty());
    }

    #[test]
    fn player_exit_releases_only_its_gateway() {
        let script = Path::new(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../service/webdav_gateway.mjs"
        ));
        let manager = WebDavGatewayManager::default();
        let config = serde_json::json!({ "url": "http://127.0.0.1:1/media.mp4" });
        let first = manager
            .start(Path::new("node"), script, &config)
            .expect("first gateway");
        let second = manager
            .start(Path::new("node"), script, &config)
            .expect("second gateway");
        let mut command = Command::new("node");
        command.args(["-e", "setTimeout(() => process.exit(0), 100)"]);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        manager.watch_player(first.clone(), command.spawn().expect("test player"));
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        while std::time::Instant::now() < deadline {
            if manager.children.lock().unwrap().len() == 1 {
                break;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        {
            let mut children = manager.children.lock().unwrap();
            assert_eq!(children.len(), 1, "exited player must release its gateway");
            assert_eq!(children[0].0, second, "other playback must remain active");
            assert!(children[0].1.try_wait().unwrap().is_none());
        }
        manager.stop(&first); // already stopped: safe and idempotent
        manager.stop(&second);
        assert!(manager.children.lock().unwrap().is_empty());
    }

    /// ★ `PLAYBACK_PLAYER_NOT_FOUND` 的**判定面**：三级全失败时 `discover()` 必须返回 `NotFound`。
    ///
    /// ⚠ 本机装有 PotPlayer ⇒ 无法在真实环境制造"三级全失败"。
    ///   此处用 `discover_with_parts()` 注入**空候选集**来复现判定分支
    ///   （⛔ 不 mock 文件系统、⛔ 不改全局状态）。
    #[test]
    fn all_levels_miss_yields_not_found() {
        // 空 manual ＋ 空 scan 目录 ⇒ 应得 NotFound（这正是 `PLAYBACK_PLAYER_NOT_FOUND` 的触发条件）
        let r = PotPlayerAdapter::discover_with_parts(None, &[], false);
        assert!(matches!(r, Discover::NotFound), "三级全空应返回 NotFound");

        // 对照：manual 命中 ⇒ Found(via=manual)（证明上面的 NotFound 不是因为实现短路）
        let exe = std::env::current_exe().expect("current_exe");
        let hit = PotPlayerAdapter::discover_with_parts(Some(&exe), &[], true);
        match hit {
            Discover::Found { via, .. } => assert_eq!(via, "manual"),
            Discover::NotFound => panic!("manual 指向真实文件应命中"),
        }
    }

    /// ★ 配置读写往返（不存在 ⇒ 默认；写后可读回）。
    #[test]
    fn config_roundtrip() {
        let dir = std::env::temp_dir().join("mycinema_t33_stage2_test");
        let _ = std::fs::create_dir_all(&dir);
        let path = dir.join("player.json");

        let missing = dir.join("definitely_missing_player.json");
        let cfg = load_config(&missing);
        assert!(cfg.potplayer_path.is_none(), "缺失文件应回默认值");

        std::fs::write(&path, r#"{"backend":"potplayer","lumoraPlayerPath":"custom-player.exe","pythonPath":"custom-python.exe"}"#).unwrap();
        let written = PlayerConfig {
            potplayer_path: Some("C:\\x\\PotPlayerMini64.exe".into()),
        };
        save_config(&path, &written).expect("save_config");
        let read = load_config(&path);
        assert_eq!(
            read.potplayer_path.as_deref(),
            Some("C:\\x\\PotPlayerMini64.exe")
        );

        let document: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(document["backend"], "potplayer");
        assert_eq!(document["lumoraPlayerPath"], "custom-player.exe");
        assert_eq!(document["pythonPath"], "custom-python.exe");
        let _ = std::fs::remove_file(&path);
    }
}
