//! Acceptance-only launch boundary. No environment variable enables this policy.
//! `--strict-player-config <absolute JSON path>` opts in; absence preserves discovery.
//! This module never kills a player, and does not prove PotPlayer /new window ownership.

use crate::player_adapter::{Discover, Launch, PlayerAdapter};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::ffi::OsString;
use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

const FLAG: &str = "--strict-player-config";
static NEXT_RUN: AtomicU64 = AtomicU64::new(0);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StrictConfig {
    potplayer_path: Option<String>,
    expected_sha256: Option<String>,
    expected_directory: PathBuf,
    audit_directory: PathBuf,
}

pub(crate) enum PreparedPlayer {
    Default(PathBuf),
    Strict(StrictPlayer),
}

enum Candidate {
    Default(PathBuf),
    Strict(ExecutableIdentity, Vec<File>),
}

pub(crate) struct StrictPlayer {
    identity: ExecutableIdentity,
    // Keep the image and its ancestors locked against replacement through spawn.
    _locks: Vec<File>,
    audit: Attempt,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub(crate) struct ExecutableIdentity {
    path: PathBuf,
    size: u64,
    sha256: String,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub(crate) struct ProcessIdentity {
    run_id: String,
    pid: u32,
    parent_pid: u32,
    created_100ns: Option<u64>,
    executable: PathBuf,
    requested_args: Vec<String>,
}

struct Attempt {
    run_id: String,
    started_unix_ms: u128,
    directory: Option<PathBuf>,
    _directory_locks: Vec<File>,
}

fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}

impl Attempt {
    fn new() -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        Self {
            run_id: format!(
                "strict-{nanos}-{}-{}",
                std::process::id(),
                NEXT_RUN.fetch_add(1, Ordering::Relaxed)
            ),
            started_unix_ms: now_ms(),
            directory: None,
            _directory_locks: Vec::new(),
        }
    }

    fn record(&self, stage: &str, details: serde_json::Value) -> Result<(), String> {
        let body = serde_json::json!({
            "schema": 1, "runId": self.run_id, "attemptUnixMs": self.started_unix_ms,
            "recordedUnixMs": now_ms(), "stage": stage, "details": details,
            "publisherSignature": "NOT VERIFIED",
            "windowOwnership": "NOT VERIFIED: /new may route to an existing instance",
            "automaticCleanup": "REFUSED: no verified window ownership",
        });
        // Also record pre-config/read failures, for which no trusted audit directory exists.
        if matches!(stage, "rejected" | "launch-error") {
            log::error!("[strict-player] {}", body);
        } else {
            log::info!("[strict-player] {}", body);
        }
        if let Some(directory) = &self.directory {
            let path = directory.join(format!("{}-{stage}.json", self.run_id));
            let mut file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(path)
                .map_err(|_| "strict-player: cannot create a unique audit record")?;
            let bytes = serde_json::to_vec_pretty(&body)
                .map_err(|_| "strict-player: cannot encode audit record")?;
            file.write_all(&bytes)
                .and_then(|_| file.sync_all())
                .map_err(|_| "strict-player: cannot persist audit record")?;
        }
        Ok(())
    }
}

/// Injectable discovery is intentionally unreachable for every strict failure.
pub(crate) fn prepare(
    default_config: &Path,
    args: impl IntoIterator<Item = OsString>,
    discover: impl FnOnce(Option<&Path>) -> Discover,
) -> Result<Option<PreparedPlayer>, String> {
    let mut audit = Attempt::new();
    let result = (|| {
        let Some(config_path) = strict_config_arg(args)? else {
            let cfg = crate::player::load_config(default_config);
            return Ok(
                match discover(cfg.potplayer_path.as_deref().map(Path::new)) {
                    Discover::Found { path, via } => {
                        log::info!("[T3.3] player found via={via}: {}", path.display());
                        Some(Candidate::Default(path))
                    }
                    Discover::NotFound => None,
                },
            );
        };
        audit.record("requested", serde_json::json!({"policy": "strict"}))?;
        let (_, mut config_locks) = lock_path(&config_path, false)?;
        let mut text = String::new();
        config_locks
            .last_mut()
            .ok_or("strict-player: config file missing")?
            .take(65537)
            .read_to_string(&mut text)
            .map_err(|_| "strict-player: cannot read config")?;
        if text.len() > 65536 {
            return Err("strict-player: config exceeds size limit".into());
        }
        let cfg: StrictConfig = serde_json::from_str(&text).map_err(
            |_| "strict-player: invalid config (use potplayerPath, expectedSha256, expectedDirectory, auditDirectory)",
        )?;
        let (directory, directory_locks) = lock_path(&cfg.audit_directory, true)?;
        audit.directory = Some(directory);
        audit._directory_locks = directory_locks;
        let path = cfg
            .potplayer_path
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .ok_or("strict-player: explicit potplayerPath is required")?;
        let exe_path = Path::new(path);
        if !exe_path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"))
        {
            return Err("strict-player: a direct .exe image is required (no shell scripts)".into());
        }
        let hash = cfg
            .expected_sha256
            .as_deref()
            .ok_or("strict-player: expectedSha256 baseline is required; launch blocked")?;
        if hash.len() != 64 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) {
            return Err("strict-player: expectedSha256 must contain exactly 64 hex digits".into());
        }
        let (canonical, mut locks) = lock_path(exe_path, false)?;
        let (expected_directory, _expected_locks) = lock_path(&cfg.expected_directory, true)?;
        if canonical.parent() != Some(expected_directory.as_path()) {
            return Err(
                "strict-player: executable is outside expectedDirectory; launch refused".into(),
            );
        }
        let exe = locks
            .last_mut()
            .ok_or("strict-player: executable file missing")?;
        let size = exe
            .metadata()
            .map_err(|_| "strict-player: cannot read executable metadata")?
            .len();
        let mut digest = Sha256::new();
        let mut chunk = [0u8; 65536];
        loop {
            let n = exe
                .read(&mut chunk)
                .map_err(|_| "strict-player: cannot hash executable")?;
            if n == 0 {
                break;
            }
            digest.update(&chunk[..n]);
        }
        let identity = ExecutableIdentity {
            path: canonical,
            size,
            sha256: format!("{:x}", digest.finalize()),
        };
        if !identity.sha256.eq_ignore_ascii_case(hash) {
            // Record the measured identity, without treating it as trusted.
            audit.record("hash-mismatch", serde_json::json!({"executable": identity}))?;
            return Err("strict-player: executable SHA-256 mismatch; launch refused".into());
        }
        check_pe_image(exe, size)?;
        audit.record(
            "verified",
            serde_json::json!({"executable": identity, "hashBaseline": "MATCHED"}),
        )?;
        Ok(Some(Candidate::Strict(identity, locks)))
    })();
    // Move the one attempt (including the audit directory locks) into the prepared launch.
    match result {
        Ok(Some(Candidate::Strict(identity, locks))) => {
            Ok(Some(PreparedPlayer::Strict(StrictPlayer {
                identity,
                _locks: locks,
                audit,
            })))
        }
        Ok(Some(Candidate::Default(path))) => Ok(Some(PreparedPlayer::Default(path))),
        Ok(None) => Ok(None),
        Err(message) => {
            if let Err(error) = audit.record("rejected", serde_json::json!({"error": message})) {
                log::error!("[strict-player] {}: {error}", audit.run_id);
            }
            Err(message)
        }
    }
}

fn strict_config_arg(args: impl IntoIterator<Item = OsString>) -> Result<Option<PathBuf>, String> {
    let mut args = args.into_iter();
    let mut config = None;
    while let Some(arg) = args.next() {
        let value = if arg == FLAG {
            Some(
                args.next()
                    .ok_or("strict-player: missing explicit config path")?,
            )
        } else if let Some(text) = arg
            .to_str()
            .and_then(|s| s.strip_prefix("--strict-player-config="))
        {
            Some(OsString::from(text))
        } else {
            if arg.to_string_lossy().starts_with("--strict-player") {
                return Err("strict-player: invalid strict policy argument".into());
            }
            None
        };
        if let Some(value) = value {
            if config.is_some() {
                return Err("strict-player: duplicate config argument".into());
            }
            let path = PathBuf::from(value);
            if !path.is_absolute() {
                return Err("strict-player: config path must be absolute".into());
            }
            config = Some(path);
        }
    }
    Ok(config)
}

impl PreparedPlayer {
    pub(crate) fn launch(self, uri: &str) -> Launch {
        match self {
            Self::Default(exe) => PlayerAdapter::active().launch(&exe, uri),
            Self::Strict(strict) => strict.launch(uri),
        }
    }
}

impl StrictPlayer {
    fn launch(self, uri: &str) -> Launch {
        self.launch_with(uri, |path, args| {
            PlayerAdapter::active().launch_with_args(path, args)
        })
    }

    fn launch_with(self, uri: &str, spawn: impl FnOnce(&Path, &[String]) -> Launch) -> Launch {
        let result = (|| {
            let args = PlayerAdapter::active().launch_args(uri)?;
            self.audit.record(
                "starting",
                serde_json::json!({"executable": self.identity, "args": args}),
            )?;
            // Exact same adapter/argv as production; no shell or fallback discovery.
            match spawn(&self.identity.path, &args) {
                Launch::Failed(error) => Err(error),
                Launch::Started(child) => {
                    let observed = observe_child(&child, &self.audit.run_id, &args);
                    let verified = observed.as_ref().is_ok_and(|p| {
                        p.executable == self.identity.path && p.created_100ns.is_some()
                    });
                    let record = self.audit.record("result", serde_json::json!({
                        "status": if verified { "SPAWNED_IDENTITY_VERIFIED" } else { "SPAWNED_IDENTITY_NOT_VERIFIED" },
                        "pid": child.id(), "parentPid": std::process::id(),
                        "parentSource": "creator of retained Child handle",
                        "process": observed.as_ref().ok(), "identityError": observed.as_ref().err(),
                        "executable": self.identity, "args": args,
                        "argsSource": "requested argv, not independent process command-line observation",
                        "cleanup": observed.as_ref().ok().map(|p| cleanup_refusal(p, p)),
                    }));
                    if !verified || record.is_err() {
                        // Never kill an unverified process, and never hide an already successful spawn.
                        let pid = child.id();
                        std::thread::spawn(move || {
                            let mut child = child;
                            let _ = child.wait();
                        });
                        return Err(format!(
                            "strict-player: process {pid} was created but identity/audit is incomplete; automatic cleanup refused, manual review required"
                        ));
                    }
                    Ok(child)
                }
            }
        })();
        match result {
            Ok(child) => Launch::Started(child),
            Err(message) => {
                if let Err(error) = self
                    .audit
                    .record("launch-error", serde_json::json!({"error": message}))
                {
                    log::error!("[strict-player] {}: {error}", self.audit.run_id);
                }
                Launch::Failed(message)
            }
        }
    }
}

// Reject obvious non-images before invoking the Windows loader (which can display
// a system dialog for an invalid/16-bit image). This is header validation, not a
// complete PE verifier, signature validation, or a substitute for a trusted hash.
fn check_pe_image(file: &mut File, size: u64) -> Result<(), String> {
    let invalid = || "strict-player: executable is not a supported PE image".to_string();
    let mut dos = [0u8; 64];
    file.seek(SeekFrom::Start(0)).map_err(|_| invalid())?;
    file.read_exact(&mut dos).map_err(|_| invalid())?;
    let offset = u32::from_le_bytes(dos[60..64].try_into().unwrap()) as u64;
    if &dos[..2] != b"MZ" || offset < 64 || offset.checked_add(26).is_none_or(|end| end > size) {
        return Err(invalid());
    }
    file.seek(SeekFrom::Start(offset)).map_err(|_| invalid())?;
    let mut pe = [0u8; 26];
    file.read_exact(&mut pe).map_err(|_| invalid())?;
    let machine = u16::from_le_bytes([pe[4], pe[5]]);
    let optional_size = u16::from_le_bytes([pe[20], pe[21]]);
    let attributes = u16::from_le_bytes([pe[22], pe[23]]);
    let magic = u16::from_le_bytes([pe[24], pe[25]]);
    if &pe[..4] != b"PE\0\0"
        || !matches!(machine, 0x14c | 0x8664 | 0xaa64)
        || optional_size < 2
        || offset + 24 + u64::from(optional_size) > size
        || attributes & 2 == 0
        || attributes & 0x2000 != 0
        || !matches!(magic, 0x10b | 0x20b)
    {
        return Err(invalid());
    }
    Ok(())
}

/// Deliberately no automatic player termination API. Matching child identity cannot
/// prove the actual /new playback window belongs to this run. Mismatches fail earlier.
pub(crate) fn cleanup_refusal(
    recorded: &ProcessIdentity,
    observed: &ProcessIdentity,
) -> &'static str {
    if recorded.run_id != observed.run_id {
        return "REFUSED: run ID mismatch";
    }
    if recorded.pid != observed.pid {
        return "REFUSED: PID mismatch";
    }
    if recorded.parent_pid != observed.parent_pid {
        return "REFUSED: parent mismatch";
    }
    if recorded.created_100ns.is_none() || recorded.created_100ns != observed.created_100ns {
        return "REFUSED: creation time missing or mismatched";
    }
    if recorded.executable != observed.executable {
        return "REFUSED: executable mismatch";
    }
    if recorded.requested_args != observed.requested_args {
        return "REFUSED: arguments mismatch";
    }
    "REFUSED: actual playback window ownership NOT VERIFIED; manual review required"
}

/// Open every component without following reparse points and retain directory
/// handles without FILE_SHARE_DELETE. The image also denies writes/deletion while
/// its hash is checked and CreateProcess runs. Network/device/ADS paths are refused.
#[cfg(windows)]
pub(crate) fn lock_path(path: &Path, directory: bool) -> Result<(PathBuf, Vec<File>), String> {
    use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
    use std::path::Prefix;
    if !path.is_absolute() {
        return Err("strict-player: absolute local path required".into());
    }
    if !matches!(path.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
    {
        return Err("strict-player: only local drive paths are supported".into());
    }
    let mut current = PathBuf::new();
    let mut locks = Vec::new();
    let components: Vec<_> = path.components().collect();
    for (index, component) in components.iter().enumerate() {
        match component {
            Component::ParentDir | Component::CurDir => {
                return Err("strict-player: ambiguous path component".into());
            }
            Component::Normal(name) if name.to_string_lossy().contains(':') => {
                return Err("strict-player: alternate data streams are forbidden".into());
            }
            _ => (),
        }
        current.push(component.as_os_str());
        if matches!(component, Component::Prefix(_)) {
            continue;
        }
        let is_directory = index + 1 < components.len() || directory;
        let metadata = std::fs::symlink_metadata(&current)
            .map_err(|_| "strict-player: path component missing or inaccessible")?;
        if metadata.file_attributes() & 0x400 != 0 {
            return Err("strict-player: reparse point/symlink/junction refused".into());
        }
        let file = OpenOptions::new()
            .read(true)
            .share_mode(if is_directory { 3 } else { 1 })
            .custom_flags(0x00200000 | 0x02000000) // OPEN_REPARSE_POINT | BACKUP_SEMANTICS
            .open(&current)
            .map_err(|_| "strict-player: cannot lock path identity")?;
        let actual = file
            .metadata()
            .map_err(|_| "strict-player: cannot inspect locked path")?;
        if actual.file_attributes() & 0x400 != 0
            || actual.is_dir() != is_directory
            || (!is_directory && !actual.is_file())
        {
            return Err("strict-player: path is redirected or has the wrong file type".into());
        }
        locks.push(file);
    }
    let canonical =
        std::fs::canonicalize(path).map_err(|_| "strict-player: cannot canonicalize path")?;
    let final_path = final_file_path(locks.last().ok_or("strict-player: empty path")?)?;
    if canonical != final_path {
        return Err("strict-player: resolved file identity changed".into());
    }
    Ok((canonical, locks))
}

#[cfg(not(windows))]
pub(crate) fn lock_path(_: &Path, _: bool) -> Result<(PathBuf, Vec<File>), String> {
    Err("strict-player: safe path locking is not implemented on this platform".into())
}

#[cfg(windows)]
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetFinalPathNameByHandleW(
        handle: *mut std::ffi::c_void,
        path: *mut u16,
        size: u32,
        flags: u32,
    ) -> u32;
    fn GetProcessTimes(
        handle: *mut std::ffi::c_void,
        creation: *mut u64,
        exit: *mut u64,
        kernel: *mut u64,
        user: *mut u64,
    ) -> i32;
    fn QueryFullProcessImageNameW(
        handle: *mut std::ffi::c_void,
        flags: u32,
        path: *mut u16,
        size: *mut u32,
    ) -> i32;
}

#[cfg(windows)]
fn final_file_path(file: &File) -> Result<PathBuf, String> {
    use std::os::windows::{ffi::OsStringExt, io::AsRawHandle};
    let mut buffer = vec![0u16; 32768];
    let size = unsafe {
        GetFinalPathNameByHandleW(
            file.as_raw_handle(),
            buffer.as_mut_ptr(),
            buffer.len() as u32,
            0,
        )
    };
    if size == 0 || size as usize >= buffer.len() {
        return Err("strict-player: cannot resolve opened file path".into());
    }
    Ok(PathBuf::from(OsString::from_wide(&buffer[..size as usize])))
}

#[cfg(windows)]
fn observe_child(
    child: &std::process::Child,
    run_id: &str,
    args: &[String],
) -> Result<ProcessIdentity, String> {
    use std::os::windows::{ffi::OsStringExt, io::AsRawHandle};
    let (mut creation, mut exit, mut kernel, mut user) = (0u64, 0u64, 0u64, 0u64);
    let mut buffer = vec![0u16; 32768];
    let mut size = buffer.len() as u32;
    let ok = unsafe {
        GetProcessTimes(
            child.as_raw_handle(),
            &mut creation,
            &mut exit,
            &mut kernel,
            &mut user,
        ) != 0
            && QueryFullProcessImageNameW(child.as_raw_handle(), 0, buffer.as_mut_ptr(), &mut size)
                != 0
    };
    if !ok || creation == 0 {
        return Err("strict-player: cannot verify child handle identity".into());
    }
    let executable =
        std::fs::canonicalize(PathBuf::from(OsString::from_wide(&buffer[..size as usize])))
            .map_err(|_| "strict-player: cannot resolve child image")?;
    Ok(ProcessIdentity {
        run_id: run_id.into(),
        pid: child.id(),
        parent_pid: std::process::id(),
        created_100ns: Some(creation),
        executable,
        requested_args: args.to_vec(),
    })
}

#[cfg(not(windows))]
fn observe_child(
    _: &std::process::Child,
    _: &str,
    _: &[String],
) -> Result<ProcessIdentity, String> {
    Err("strict-player: child identity unavailable on this platform".into())
}

#[cfg(test)]
#[path = "player_policy_tests.rs"]
mod tests;
