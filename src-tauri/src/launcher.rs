//! Durable versioned installation coordinator. Never touches application data.
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    thread,
    time::{Duration, Instant},
};
const SLOTS: [&str; 2] = ["launcher-state.0.json", "launcher-state.1.json"];
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
struct State {
    generation: u64,
    active: String,
    previous: String,
    pending: String,
    #[serde(default)]
    rejected: Vec<String>,
}
fn invalid(s: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, s)
}
fn version(s: &str) -> Option<semver::Version> {
    semver::Version::parse(s).ok()
}
fn hash(b: &[u8]) -> String {
    format!("{:x}", Sha256::digest(b))
}
fn atomic(p: &Path, b: &[u8]) -> io::Result<()> {
    let tmp = p.with_extension("tmp");
    let mut f = File::create(&tmp)?;
    f.write_all(b)?;
    f.sync_all()?;
    drop(f);
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        #[link(name = "kernel32")]
        unsafe extern "system" {
            fn MoveFileExW(a: *const u16, b: *const u16, f: u32) -> i32;
        }
        let from: Vec<u16> = tmp.as_os_str().encode_wide().chain(Some(0)).collect();
        let to: Vec<u16> = p.as_os_str().encode_wide().chain(Some(0)).collect();
        if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 0x1 | 0x8) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        fs::rename(tmp, p)
    }
}
fn slot(root: &Path, i: usize) -> Option<State> {
    let v: serde_json::Value = serde_json::from_slice(&fs::read(root.join(SLOTS[i])).ok()?).ok()?;
    let s: State = serde_json::from_value(v.get("state")?.clone()).ok()?;
    if version(&s.active).is_none()
        || (!s.previous.is_empty() && version(&s.previous).is_none())
        || (!s.pending.is_empty() && version(&s.pending).is_none())
        || s.rejected.iter().any(|v| version(v).is_none())
    {
        return None;
    }
    (v.get("sha256")?.as_str()? == hash(&serde_json::to_vec(&s).ok()?)).then_some(s)
}
fn load(root: &Path) -> io::Result<Option<State>> {
    let s = (0..2)
        .filter_map(|i| slot(root, i))
        .max_by_key(|s| s.generation);
    if s.is_none() && SLOTS.iter().any(|p| root.join(p).exists()) {
        Err(invalid(
            "Both state slots are invalid. All versions are preserved; repair with the trusted installer.",
        ))
    } else {
        Ok(s)
    }
}
fn save(root: &Path, s: &mut State) -> io::Result<()> {
    let newest = (0..2)
        .filter_map(|i| slot(root, i).map(|s| (i, s.generation)))
        .max_by_key(|(_, g)| *g);
    let target = newest.map(|(i, _)| 1 - i).unwrap_or(0);
    let mut next = s.clone();
    next.generation = newest
        .map(|(_, g)| g)
        .unwrap_or(s.generation)
        .checked_add(1)
        .ok_or_else(|| invalid("State generation overflow"))?;
    let h = hash(&serde_json::to_vec(&next)?);
    atomic(
        &root.join(SLOTS[target]),
        &serde_json::to_vec(&serde_json::json!({"state":next,"sha256":h}))?,
    )?;
    *s = next;
    Ok(())
}
struct Lock {
    _file: File,
}
fn named_lock(root: &Path, name: &str) -> io::Result<Lock> {
    let mut o = OpenOptions::new();
    o.read(true).write(true).create(true).truncate(false);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        o.share_mode(0);
    }
    Ok(Lock {
        _file: o.open(root.join(name))?,
    })
}
fn lock(root: &Path) -> io::Result<Lock> {
    named_lock(root, "launcher.lock")
}
/// Held for the lifetime of the actual Tauri process, independently of launcher.
pub fn running_guard() -> io::Result<Option<impl Sized>> {
    let Some(root) = installed_root(&std::env::current_exe()?) else {
        return Ok(None);
    };
    let guard = named_lock(&root, "application.lock")?;
    #[cfg(windows)]
    watch_uncommitted(&root)?;
    Ok(Some(guard))
}
// A candidate must not outlive a coordinator which died before committing it.
// Once acquired, the OS handle tracks that exact process. The watch is also
// bounded if acquisition raced process termination. A committed application is
// deliberately independent and continues normally when its launcher exits.
#[cfg(windows)]
fn watch_uncommitted(root: &Path) -> io::Result<()> {
    use std::ffi::c_void;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn OpenProcess(a: u32, inherit: i32, pid: u32) -> *mut c_void;
        fn WaitForSingleObject(handle: *mut c_void, timeout: u32) -> u32;
        fn CloseHandle(handle: *mut c_void) -> i32;
    }
    let Some(v) = std::env::var("LUMORA_LAUNCHER_VERSION").ok() else {
        return Ok(());
    };
    if load(root)?.map(|s| s.pending != v).unwrap_or(true) {
        return Ok(());
    }
    let pid: u32 = std::env::var("LUMORA_LAUNCHER_PID")
        .map_err(io::Error::other)?
        .parse()
        .map_err(io::Error::other)?;
    let handle = unsafe { OpenProcess(0x00100000, 0, pid) };
    if handle.is_null() {
        return Err(invalid(
            "Candidate coordinator unavailable; restart through Launcher",
        ));
    }
    let handle = handle as usize;
    let root = root.to_path_buf();
    thread::spawn(move || {
        let started = Instant::now();
        loop {
            let result = unsafe { WaitForSingleObject(handle as *mut c_void, 250) };
            let committed = load(&root)
                .ok()
                .flatten()
                .map(|s| s.active == v && s.pending.is_empty())
                .unwrap_or(false);
            if committed {
                unsafe {
                    CloseHandle(handle as *mut c_void);
                }
                return;
            }
            if result != 258 || started.elapsed() >= Duration::from_secs(60) {
                unsafe {
                    CloseHandle(handle as *mut c_void);
                }
                log(
                    &root,
                    "candidate coordinator exited before durable commit; candidate exits",
                );
                std::process::exit(46);
            }
        }
    });
    Ok(())
}
fn complete(root: &Path, v: &str) -> bool {
    if version(v).is_none() {
        return false;
    }
    let dir = root.join("versions").join(v);
    match fs::read_to_string(dir.join(".complete")).as_deref() {
        Ok(marker)
            if marker.trim() == v
                && (dir.join(".sealed").exists() || dir.join(".payload.json").exists()) =>
        {
            payload_valid(&dir, v).is_ok()
        }
        // Compatibility with already installed versioned/legacy builds. Their
        // authenticity cannot be reconstructed: health checking still applies.
        Ok(marker) if marker.trim() == v => dir.join("app.exe").is_file(),
        _ => false,
    }
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Inventory {
    version: String,
    files: std::collections::BTreeMap<String, String>,
}
fn inventory(dir: &Path) -> io::Result<std::collections::BTreeMap<String, String>> {
    fn visit(
        base: &Path,
        dir: &Path,
        files: &mut std::collections::BTreeMap<String, String>,
    ) -> io::Result<()> {
        for e in fs::read_dir(dir)? {
            let e = e?;
            if e.file_type()?.is_symlink() {
                return Err(invalid("Linked payload file refused"));
            }
            if e.file_type()?.is_dir() {
                visit(base, &e.path(), files)?;
            } else {
                let name = e
                    .path()
                    .strip_prefix(base)
                    .map_err(io::Error::other)?
                    .to_string_lossy()
                    .replace('\\', "/");
                if name == ".complete" || name == ".payload.json" || name == ".sealed" {
                    continue;
                }
                files.insert(name, hash(&fs::read(e.path())?));
            }
        }
        Ok(())
    }
    let mut files = std::collections::BTreeMap::new();
    visit(dir, dir, &mut files)?;
    if !files.contains_key("app.exe") {
        return Err(invalid("Payload executable missing"));
    }
    Ok(files)
}
fn payload_valid(dir: &Path, v: &str) -> io::Result<()> {
    let manifest: Inventory = serde_json::from_slice(&fs::read(dir.join(".payload.json"))?)?;
    if manifest.version != v || manifest.files != inventory(dir)? {
        return Err(invalid(
            "Payload files changed or missing; use a signed installer repair",
        ));
    }
    Ok(())
}
fn durable_rename(from: &Path, to: &Path) -> io::Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        #[link(name = "kernel32")]
        unsafe extern "system" {
            fn MoveFileExW(a: *const u16, b: *const u16, f: u32) -> i32;
        }
        let a: Vec<u16> = from.as_os_str().encode_wide().chain(Some(0)).collect();
        let b: Vec<u16> = to.as_os_str().encode_wide().chain(Some(0)).collect();
        if unsafe { MoveFileExW(a.as_ptr(), b.as_ptr(), 8) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        fs::rename(from, to)
    }
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PayloadSwap {
    version: String,
    backup: String,
}
fn recover_payload(root: &Path) -> io::Result<()> {
    let path = root.join("payload-swap.json");
    if !path.exists() {
        return Ok(());
    }
    let job: PayloadSwap = serde_json::from_slice(&fs::read(&path)?)?;
    if version(&job.version).is_none()
        || job.backup.is_empty()
        || !job.backup.bytes().all(|c| c.is_ascii_digit() || c == b'-')
    {
        return Err(invalid(
            "Payload repair journal damaged; preserve directories and rerun trusted installer",
        ));
    }
    let target = root.join("versions").join(&job.version);
    let backup = root.join(".damaged").join(&job.backup);
    if !target.exists() && backup.exists() {
        durable_rename(&backup, &target)?;
    }
    if !target.exists() {
        return Err(invalid(
            "Incomplete payload publication; rerun signed repair installer",
        ));
    }
    fs::remove_file(path)?;
    Ok(())
}
// Only called by the installer after ALL extracted files succeeded. Installation
// lock is owned by NSIS. Original directory is retained, including during repair.
fn publish_payload(root: &Path, v: &str) -> io::Result<()> {
    if version(v).is_none() {
        return Err(invalid("Invalid payload version"));
    }
    recover_payload(root)?;
    let stage = root.join(".staging").join(v);
    let files = inventory(&stage)?;
    atomic(
        &stage.join(".payload.json"),
        &serde_json::to_vec(&Inventory {
            version: v.into(),
            files,
        })?,
    )?;
    // Keep .complete compatible with earlier stable launchers. The separate
    // seal requires the inventory even when that inventory has gone missing.
    atomic(&stage.join(".sealed"), v.as_bytes())?;
    atomic(&stage.join(".complete"), v.as_bytes())?;
    payload_valid(&stage, v)?;
    let target = root.join("versions").join(v);
    fs::create_dir_all(root.join("versions"))?;
    if target.exists() {
        fs::create_dir_all(root.join(".damaged"))?;
        let backup = format!(
            "{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_err(io::Error::other)?
                .as_nanos()
        );
        atomic(
            &root.join("payload-swap.json"),
            &serde_json::to_vec(&PayloadSwap {
                version: v.into(),
                backup: backup.clone(),
            })?,
        )?;
        durable_rename(&target, &root.join(".damaged").join(backup))?;
        if let Err(e) = durable_rename(&stage, &target) {
            recover_payload(root)?;
            return Err(e);
        }
        recover_payload(root)?;
    } else {
        durable_rename(&stage, &target)?;
    }
    Ok(())
}
fn available(root: &Path) -> Vec<String> {
    let mut all: Vec<_> = fs::read_dir(root.join("versions"))
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|v| complete(root, v))
        .collect();
    all.sort_by_key(|v| version(v));
    all
}
fn bootstrap(root: &Path) -> io::Result<State> {
    if let Some(s) = load(root)? {
        return Ok(s);
    }
    let active = available(root).first().cloned().ok_or_else(|| {
        invalid("No complete application version; run the trusted installer to repair")
    })?;
    let mut s = State {
        generation: 0,
        active,
        previous: String::new(),
        pending: String::new(),
        rejected: vec![],
    };
    save(root, &mut s)?;
    save(root, &mut s)?;
    Ok(s)
}
fn reject(root: &Path, s: &mut State) -> io::Result<()> {
    if !s.pending.is_empty() {
        if !s.rejected.contains(&s.pending) {
            s.rejected.push(s.pending.clone());
        }
        s.pending.clear();
        save(root, s)?;
    }
    Ok(())
}
fn log(root: &Path, text: &str) {
    if let Ok(mut f) = OpenOptions::new()
        .append(true)
        .create(true)
        .open(root.join("launcher.log"))
    {
        let _ = writeln!(
            f,
            "{:?} pid={} {text}",
            std::time::SystemTime::now(),
            std::process::id()
        );
        let _ = f.sync_all();
    }
}
fn start(root: &Path, v: &str) -> io::Result<(Child, PathBuf, String)> {
    if !complete(root, v) {
        return Err(invalid("Incomplete application version"));
    }
    let token = format!(
        "{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(io::Error::other)?
            .as_nanos()
    );
    let health = root.join(format!(".health-{token}.json"));
    let child = Command::new(root.join("versions").join(v).join("app.exe"))
        .env("LUMORA_HEALTH_FILE", &health)
        .env("LUMORA_HEALTH_TOKEN", &token)
        .env("LUMORA_LAUNCHER_VERSION", v)
        .env("LUMORA_LAUNCHER_PID", std::process::id().to_string())
        .args(
            std::env::args_os()
                .skip(1)
                .take_while(|a| !a.to_string_lossy().starts_with("--lumora-")),
        )
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    log(root, &format!("spawn {v} pid={}", child.id()));
    Ok((child, health, token))
}
fn healthy(root: &Path, v: &str) -> io::Result<Child> {
    let (mut child, path, token) = start(root, v)?;
    let mut confirmed = None;
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(45) {
        if child.try_wait()?.is_some() {
            break;
        }
        let ack = fs::read(&path)
            .ok()
            .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok());
        if ack
            .map(|a| a["token"] == token && a["version"] == v && a["pid"] == child.id())
            .unwrap_or(false)
        {
            let at = confirmed.get_or_insert_with(Instant::now);
            if at.elapsed() >= Duration::from_secs(3) {
                let _ = fs::remove_file(path);
                log(root, &format!("healthy {v}"));
                return Ok(child);
            }
        }
        thread::sleep(Duration::from_millis(100));
    }
    let _ = child.kill();
    let _ = child.wait();
    let _ = fs::remove_file(path);
    log(root, &format!("health-failed {v}"));
    Err(invalid(
        "Application exited or did not confirm frontend and database health in 45 seconds",
    ))
}
// Legacy rollback targets predate the health IPC protocol. They are retained
// as previously installed recovery targets, NEVER accepted as new candidates.
fn known_version(root: &Path, v: &str) -> io::Result<Child> {
    if !root.join("versions").join(v).join(".legacy").exists() {
        return healthy(root, v);
    }
    let (mut child, _, _) = start(root, v)?;
    thread::sleep(Duration::from_secs(3));
    if child.try_wait()?.is_some() {
        return Err(invalid("Legacy recovery process exited"));
    }
    log(
        root,
        &format!(
            "legacy-recovery-started {v}; old build has no health IPC, user must confirm operation"
        ),
    );
    Ok(child)
}
fn launch(root: &Path, s: &mut State, candidate: Option<String>) -> io::Result<()> {
    if let Some(v) = candidate {
        s.pending = v.clone();
        save(root, s)?;
        #[cfg(debug_assertions)]
        if let Ok(ms) = std::env::var("LUMORA_TEST_HOLD_PENDING_MS") {
            thread::sleep(Duration::from_millis(ms.parse().unwrap_or(0)));
        }
        match healthy(root, &v) {
            Ok(mut child) => {
                let mut next = s.clone();
                if s.active != v {
                    next.previous = s.active.clone();
                }
                next.active = v;
                next.pending.clear();
                if let Err(e) = save(root, &mut next) {
                    let _ = child.kill();
                    let _ = child.wait();
                    log(root, &format!("commit-failed {e}"));
                    reject(root, s)?;
                    known_version(root, &s.active)?;
                    return Err(e);
                }
                *s = next;
                log(
                    root,
                    &format!("committed {} previous={}", s.active, s.previous),
                );
                return Ok(());
            }
            Err(e) => {
                log(root, &format!("rollback {}: {e}", s.active));
                reject(root, s)?;
            }
        }
    }
    if !s.rejected.contains(&s.active) && known_version(root, &s.active).is_ok() {
        return Ok(());
    }
    if !s.previous.is_empty() && complete(root, &s.previous) && !s.rejected.contains(&s.previous) {
        let mut child = known_version(root, &s.previous)?;
        let failed = s.active.clone();
        s.active = s.previous.clone();
        s.previous.clear();
        s.rejected.push(failed);
        if let Err(e) = save(root, s) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(e);
        }
        return Ok(());
    }
    Err(invalid(
        "No healthy version available; all versions and user data preserved. Repair with the trusted installer.",
    ))
}
#[derive(Serialize, Deserialize)]
struct Job {
    version: String,
    sha256: String,
    signature: String,
}
fn verify(bytes: &[u8], job: &Job) -> io::Result<()> {
    if version(&job.version).is_none() || hash(bytes) != job.sha256 {
        return Err(invalid("Update hash/version invalid"));
    }
    fn decode(s: &str) -> io::Result<String> {
        use base64::Engine;
        String::from_utf8(
            base64::engine::general_purpose::STANDARD
                .decode(s.trim())
                .map_err(io::Error::other)?,
        )
        .map_err(io::Error::other)
    }
    let key = minisign_verify::PublicKey::decode(&decode(env!("LUMORA_UPDATER_PUBLIC_KEY"))?)
        .map_err(io::Error::other)?;
    let sig =
        minisign_verify::Signature::decode(&decode(&job.signature)?).map_err(io::Error::other)?;
    key.verify(bytes, &sig, true).map_err(io::Error::other)?;
    let versions: Vec<_> = sig
        .trusted_comment()
        .split('\t')
        .filter_map(|s| s.strip_prefix("version:"))
        .collect();
    if versions.as_slice() != [job.version.as_str()] {
        return Err(invalid("Signed version mismatch"));
    }
    Ok(())
}
fn installed_root(exe: &Path) -> Option<PathBuf> {
    let p = exe.parent()?;
    if p.parent()?.file_name()? != "versions" {
        return None;
    }
    p.parent()?.parent().map(Path::to_path_buf)
}
/// Official Tauri download verification, SHA-256 and version binding precede this.
/// The independent launcher verifies again before executing the installer.
pub fn handoff(bytes: &[u8], v: &str, sha: &str, sig: &str) -> io::Result<()> {
    let root=installed_root(&std::env::current_exe()?).ok_or_else(||invalid("Versioned installation required. Use the trusted installer to migrate the legacy layout."))?;
    let _guard = lock(&root)?;
    let job = Job {
        version: v.into(),
        sha256: sha.into(),
        signature: sig.into(),
    };
    verify(bytes, &job)?;
    let dir = root.join(".updates");
    fs::create_dir_all(&dir)?;
    atomic(&dir.join("installer.exe"), bytes)?;
    atomic(&dir.join("job.json"), &serde_json::to_vec(&job)?)?;
    Command::new(root.join("app.exe"))
        .arg("--lumora-apply")
        .arg(std::process::id().to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    Ok(())
}
pub fn maybe_run() -> bool {
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    let Some(root) = installed_root(&exe) else {
        return false;
    };
    if std::env::var_os("LUMORA_HEALTH_TOKEN").is_some()
        && std::env::var_os("LUMORA_HEALTH_FILE").is_some()
    {
        return false;
    }
    let _ = Command::new(root.join("app.exe"))
        .args(std::env::args_os().skip(1))
        .spawn();
    true
}
pub fn acknowledge(v: &str) -> io::Result<()> {
    let Ok(token) = std::env::var("LUMORA_HEALTH_TOKEN") else {
        return Ok(());
    };
    let path = PathBuf::from(std::env::var("LUMORA_HEALTH_FILE").map_err(io::Error::other)?);
    let root = installed_root(&std::env::current_exe()?)
        .ok_or_else(|| invalid("Invalid health layout"))?;
    if path.parent() != Some(root.as_path())
        || std::env::var("LUMORA_LAUNCHER_VERSION").ok().as_deref() != Some(v)
    {
        return Err(invalid("Health path/version mismatch"));
    }
    #[cfg(debug_assertions)]
    if std::env::var("LUMORA_TEST_FAULT_VERSION").ok().as_deref() == Some(v) {
        match std::env::var("LUMORA_TEST_FAULT").as_deref() {
            Ok("crash") => std::process::exit(43),
            Ok("timeout") => return Ok(()),
            _ => (),
        }
    }
    atomic(
        &path,
        &serde_json::to_vec(
            &serde_json::json!({"version":v,"token":token,"pid":std::process::id()}),
        )?,
    )
}
fn migrate(root: &Path, v: &str) -> io::Result<()> {
    if version(v).is_none() {
        return Err(invalid("Invalid legacy version"));
    }
    if load(root)?.is_some() {
        return Ok(());
    }
    fn copy(from: &Path, to: &Path) -> io::Result<()> {
        if fs::symlink_metadata(from)?.file_type().is_symlink() {
            return Err(invalid("Symlink in legacy payload"));
        }
        if from.is_dir() {
            fs::create_dir_all(to)?;
            for e in fs::read_dir(from)? {
                let e = e?;
                copy(&e.path(), &to.join(e.file_name()))?;
            }
        } else {
            fs::copy(from, to)?;
            OpenOptions::new().write(true).open(to)?.sync_all()?;
        }
        Ok(())
    }
    if complete(root, v) {
        atomic(&root.join(".legacy-layout"), v.as_bytes())?;
        bootstrap(root)?;
        return Ok(());
    }
    let staging = root.join(".staging").join(format!("legacy-{v}"));
    if staging.exists() {
        return Err(invalid(
            "Incomplete legacy snapshot; repair with the original installer",
        ));
    }
    fs::create_dir_all(&staging)?;
    for n in [
        "app.exe",
        "service",
        "repository",
        "scanner",
        "runtime",
        "migrations",
    ] {
        copy(&root.join(n), &staging.join(n))?;
    }
    atomic(&staging.join(".legacy"), v.as_bytes())?;
    atomic(&staging.join(".complete"), v.as_bytes())?;
    fs::create_dir_all(root.join("versions"))?;
    fs::rename(staging, root.join("versions").join(v))?;
    atomic(&root.join(".legacy-layout"), v.as_bytes())?;
    bootstrap(root)?;
    Ok(())
}
pub fn entry() -> io::Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let installer_command = matches!(
        args.first().map(String::as_str),
        Some("--lumora-migrate" | "--lumora-publish-payload" | "--lumora-prepare-payload")
    );
    let root = if installer_command {
        PathBuf::from(args.get(1).ok_or_else(|| invalid("Legacy root missing"))?)
    } else {
        std::env::current_exe()?
            .parent()
            .ok_or_else(|| invalid("Launcher path"))?
            .to_path_buf()
    };
    if installer_command && args[0] != "--lumora-migrate" {
        let v = args
            .get(2)
            .ok_or_else(|| invalid("Payload version required"))?;
        if version(v).is_none() {
            return Err(invalid("Invalid payload version"));
        }
        if args[0] == "--lumora-publish-payload" {
            return publish_payload(&root, v);
        }
        recover_payload(&root)?;
        let stage = root.join(".staging").join(v);
        if stage.exists() {
            fs::create_dir_all(root.join(".damaged"))?;
            let stamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_err(io::Error::other)?
                .as_nanos();
            durable_rename(
                &stage,
                &root.join(".damaged").join(format!("staging-{stamp}")),
            )?;
        }
        return Ok(());
    }
    if args.first().map(String::as_str) == Some("--lumora-apply") {
        let pid = args
            .get(1)
            .ok_or_else(|| invalid("Parent PID missing"))?
            .parse()
            .map_err(io::Error::other)?;
        wait_pid(pid)?;
    }
    let _guard = match lock(&root) {
        Ok(g) => g,
        Err(e)
            if matches!(e.raw_os_error(), Some(32) | Some(33))
                && !args
                    .first()
                    .map(|s| s.starts_with("--lumora-"))
                    .unwrap_or(false) =>
        {
            // Another launcher already owns startup/recovery. A duplicate
            // normal launch has no work to perform and must not show an error.
            return Ok(());
        }
        Err(e) => return Err(e),
    };
    if args.first().map(String::as_str) == Some("--lumora-migrate") {
        return migrate(
            &root,
            args.get(2)
                .ok_or_else(|| invalid("Legacy version missing"))?,
        );
    }
    // A second normal launch must never quarantine the running active version.
    let mut attempts = 0;
    loop {
        match named_lock(&root, "application.lock") {
            Ok(probe) => {
                drop(probe);
                break;
            }
            Err(e) if matches!(e.raw_os_error(), Some(32) | Some(33)) => {
                if load(&root)?.map(|s| !s.pending.is_empty()).unwrap_or(false) {
                    // The previous coordinator no longer owns launcher.lock. Give
                    // its uncommitted candidate time to observe that OS handle and
                    // exit; never silently leave an orphan candidate running.
                    if attempts >= 50 {
                        return Err(invalid(
                            "Unconfirmed application still running. Close it and restart Lumora to recover; all versions are preserved.",
                        ));
                    }
                    attempts += 1;
                    thread::sleep(Duration::from_millis(100));
                    continue;
                }
                log(&root, "already running; no state change");
                return Ok(());
            }
            Err(e) => return Err(e),
        }
    }
    // A surviving installer owns this lock even if the coordinator was killed.
    // Never recover pending state while payload publication is still in progress.
    let _installer_probe = named_lock(&root, "installation.lock")?;
    drop(_installer_probe);
    recover_payload(&root)?;
    if args.first().map(String::as_str) == Some("--lumora-repair-state") {
        let v = args
            .get(1)
            .ok_or_else(|| invalid("Explicit recovery version required"))?;
        if !complete(&root, v) {
            return Err(invalid("Selected repair payload incomplete"));
        }
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(io::Error::other)?
            .as_nanos();
        for name in SLOTS {
            let from = root.join(name);
            if from.exists() {
                fs::rename(&from, root.join(format!("{name}.corrupt-{stamp}")))?;
            }
        }
        let mut s = State {
            generation: 0,
            active: v.clone(),
            previous: String::new(),
            pending: String::new(),
            rejected: available(&root)
                .into_iter()
                .filter(|other| version(other) > version(v))
                .collect(),
        };
        save(&root, &mut s)?;
        save(&root, &mut s)?;
        log(
            &root,
            &format!("operator repair selected {v}; newer payloads quarantined"),
        );
        return Ok(());
    }
    let mut s = bootstrap(&root)?;
    reject(&root, &mut s)?;
    let repair = args.first().map(String::as_str) == Some("--lumora-repair");
    if repair || args.first().map(String::as_str) == Some("--lumora-apply") {
        let dir = root.join(".updates");
        if repair {
            let bytes = fs::read(
                args.get(1)
                    .ok_or_else(|| invalid("Repair installer required"))?,
            )?;
            let job: Job = serde_json::from_slice(&fs::read(
                args.get(2)
                    .ok_or_else(|| invalid("Repair signed job required"))?,
            )?)?;
            verify(&bytes, &job)?;
            if version(&job.version) < version(&s.active) {
                return Err(invalid("Repair downgrade refused"));
            }
            fs::create_dir_all(&dir)?;
            atomic(&dir.join("installer.exe"), &bytes)?;
            atomic(&dir.join("job.json"), &serde_json::to_vec(&job)?)?;
        }
        let job: Job = serde_json::from_slice(&fs::read(dir.join("job.json"))?)?;
        let bytes = fs::read(dir.join("installer.exe"))?;
        verify(&bytes, &job)?;
        if version(&job.version) < version(&s.active)
            || (!repair && version(&job.version) == version(&s.active))
        {
            return Err(invalid("Downgrade/replay refused"));
        }
        s.pending = job.version.clone();
        save(&root, &mut s)?;
        log(&root, &format!("installing {}", job.version));
        let mut installer = Command::new(dir.join("installer.exe"));
        installer.args(["/S", "/UPDATE", "/NS"]);
        if repair {
            installer.arg("/REPAIRPAYLOAD");
        }
        let result = installer.arg(format!("/D={}", root.display())).status();
        if !matches!(result,Ok(code) if code.success()) || !complete(&root, &job.version) {
            log(&root, &format!("installer-failed {result:?}"));
            reject(&root, &mut s)?;
            return launch(&root, &mut s, None);
        }
        if repair {
            s.rejected.retain(|v| v != &job.version);
            save(&root, &mut s)?;
        }
        return launch(&root, &mut s, Some(job.version));
    }
    let candidate = available(&root)
        .into_iter()
        .rev()
        .find(|v| version(v) > version(&s.active) && !s.rejected.contains(v));
    let r = launch(&root, &mut s, candidate);
    if let Err(e) = &r {
        log(&root, &format!("stopped: {e}"));
    }
    r
}
#[cfg(windows)]
fn wait_pid(pid: u32) -> io::Result<()> {
    use std::ffi::c_void;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn OpenProcess(a: u32, i: i32, p: u32) -> *mut c_void;
        fn WaitForSingleObject(h: *mut c_void, ms: u32) -> u32;
        fn CloseHandle(h: *mut c_void) -> i32;
    }
    unsafe {
        let h = OpenProcess(0x00100000, 0, pid);
        if h.is_null() {
            let e = io::Error::last_os_error();
            if e.raw_os_error() == Some(87) {
                return Ok(());
            }
            return Err(e);
        }
        let r = WaitForSingleObject(h, 60000);
        CloseHandle(h);
        if r != 0 {
            return Err(invalid(
                "Old application did not exit within 60 seconds; update cancelled",
            ));
        }
    }
    Ok(())
}
#[cfg(not(windows))]
fn wait_pid(_: u32) -> io::Result<()> {
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    struct Temp(PathBuf);
    impl Temp {
        fn new() -> Self {
            let p = std::env::temp_dir().join(format!(
                "lumora-state-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
            fs::create_dir_all(&p).unwrap();
            Self(p)
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn initial() -> State {
        State {
            generation: 0,
            active: "1.0.0".into(),
            previous: String::new(),
            pending: String::new(),
            rejected: vec![],
        }
    }
    #[test]
    fn alternating_slots_keep_previous_commit() {
        let t = Temp::new();
        let mut s = initial();
        for i in 1..6 {
            save(&t.0, &mut s).unwrap();
            assert_eq!(s.generation, i);
            assert_eq!(load(&t.0).unwrap().unwrap(), s);
        }
        assert_eq!(slot(&t.0, 0).unwrap().generation, 5);
        assert_eq!(slot(&t.0, 1).unwrap().generation, 4);
    }
    #[test]
    fn failed_persistence_keeps_recovery_and_generation() {
        let t = Temp::new();
        let mut s = initial();
        save(&t.0, &mut s).unwrap();
        let old = s.clone();
        fs::create_dir(t.0.join("launcher-state.1.tmp")).unwrap();
        s.pending = "1.0.1".into();
        assert!(save(&t.0, &mut s).is_err());
        assert_eq!(s.generation, old.generation);
        assert_eq!(load(&t.0).unwrap().unwrap(), old);
    }
    #[cfg(windows)]
    #[test]
    fn failed_atomic_replace_preserves_both_commits() {
        use std::os::windows::fs::OpenOptionsExt;
        let t = Temp::new();
        let mut s = initial();
        save(&t.0, &mut s).unwrap();
        save(&t.0, &mut s).unwrap();
        let old = s.clone();
        let bytes = fs::read(t.0.join(SLOTS[0])).unwrap();
        let held = OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(t.0.join(SLOTS[0]))
            .unwrap();
        s.pending = "1.0.1".into();
        assert!(save(&t.0, &mut s).is_err());
        assert_eq!(s.generation, old.generation);
        assert_eq!(fs::read(t.0.join(SLOTS[0])).unwrap(), bytes);
        assert_eq!(load(&t.0).unwrap().unwrap(), old);
        drop(held);
        save(&t.0, &mut s).unwrap();
        assert_eq!(load(&t.0).unwrap().unwrap(), s);
    }
    #[test]
    fn edited_checksum_and_invalid_versions_are_rejected() {
        let t = Temp::new();
        let mut s = initial();
        save(&t.0, &mut s).unwrap();
        let path = t.0.join(SLOTS[0]);
        let mut envelope: serde_json::Value =
            serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        envelope["state"]["active"] = "1.0.9".into();
        fs::write(&path, serde_json::to_vec(&envelope).unwrap()).unwrap();
        assert!(load(&t.0).is_err());
        s.active = "../unsafe".into();
        envelope["state"] = serde_json::to_value(&s).unwrap();
        envelope["sha256"] = hash(&serde_json::to_vec(&s).unwrap()).into();
        fs::write(&path, serde_json::to_vec(&envelope).unwrap()).unwrap();
        assert!(load(&t.0).is_err());
    }
    #[test]
    fn corrupt_latest_uses_previous_both_corrupt_stop() {
        let t = Temp::new();
        let mut s = initial();
        save(&t.0, &mut s).unwrap();
        save(&t.0, &mut s).unwrap();
        fs::write(t.0.join(SLOTS[1]), "corrupt").unwrap();
        assert_eq!(load(&t.0).unwrap().unwrap().generation, 1);
        fs::write(t.0.join(SLOTS[0]), "corrupt").unwrap();
        assert!(load(&t.0).is_err());
    }
    #[test]
    fn interrupted_switch_is_quarantined() {
        let t = Temp::new();
        let mut s = initial();
        s.pending = "1.0.1".into();
        save(&t.0, &mut s).unwrap();
        reject(&t.0, &mut s).unwrap();
        assert_eq!(s.active, "1.0.0");
        assert_eq!(s.rejected, vec!["1.0.1"]);
        assert!(s.pending.is_empty());
    }
    #[test]
    fn incomplete_directory_never_selected() {
        let t = Temp::new();
        fs::create_dir_all(t.0.join("versions/1.0.1")).unwrap();
        fs::write(t.0.join("versions/1.0.1/app.exe"), "partial").unwrap();
        assert!(available(&t.0).is_empty());
    }
    #[test]
    fn sealed_payload_detects_missing_changed_and_extra_files() {
        let t = Temp::new();
        let stage = t.0.join(".staging/1.0.0");
        fs::create_dir_all(&stage).unwrap();
        fs::write(stage.join("app.exe"), b"original").unwrap();
        fs::write(stage.join("resource"), b"resource").unwrap();
        publish_payload(&t.0, "1.0.0").unwrap();
        assert!(complete(&t.0, "1.0.0"));
        let dir = t.0.join("versions/1.0.0");
        fs::write(dir.join("resource"), b"tampered").unwrap();
        assert!(!complete(&t.0, "1.0.0"));
        fs::remove_file(dir.join("resource")).unwrap();
        assert!(!complete(&t.0, "1.0.0"));
        fs::write(dir.join("resource"), b"resource").unwrap();
        fs::write(dir.join("extra.dll"), b"unexpected").unwrap();
        assert!(!complete(&t.0, "1.0.0"));
    }
    #[test]
    fn payload_repair_retains_old_bytes_and_recovers_interrupted_rename() {
        let t = Temp::new();
        let stage = t.0.join(".staging/1.0.0");
        fs::create_dir_all(&stage).unwrap();
        fs::write(stage.join("app.exe"), b"old").unwrap();
        publish_payload(&t.0, "1.0.0").unwrap();
        fs::create_dir_all(&stage).unwrap();
        fs::write(stage.join("app.exe"), b"new").unwrap();
        publish_payload(&t.0, "1.0.0").unwrap();
        let backup = fs::read_dir(t.0.join(".damaged"))
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path();
        assert_eq!(fs::read(backup.join("app.exe")).unwrap(), b"old");
        fs::write(
            t.0.join("payload-swap.json"),
            serde_json::to_vec(&PayloadSwap {
                version: "1.0.0".into(),
                backup: "123-456".into(),
            })
            .unwrap(),
        )
        .unwrap();
        durable_rename(&t.0.join("versions/1.0.0"), &t.0.join(".damaged/123-456")).unwrap();
        recover_payload(&t.0).unwrap();
        assert!(complete(&t.0, "1.0.0"));
        assert_eq!(
            fs::read(t.0.join("versions/1.0.0/app.exe")).unwrap(),
            b"new"
        );
    }
}
