//! Isolated versioned-launcher prototype for Lumora updater recovery.
//!
//! This binary is deliberately independent from the Tauri app until its
//! Windows fault-injection tests pass. It keeps immutable version directories
//! and uses two checksummed state slots, so a torn state write leaves a valid
//! previous slot. It never touches a user-data directory.
use std::env;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const HEALTH_WAIT: Duration = Duration::from_secs(5);
const HEALTH_GRACE: Duration = Duration::from_millis(750);

#[derive(Clone, Debug, PartialEq, Eq)]
struct State {
    generation: u64,
    active: String,
    previous: String,
    pending: String,
    attempts: u8,
}

fn fail(message: &str) -> ! {
    eprintln!("launcher: {message}");
    std::process::exit(2)
}

fn hash(text: &str) -> u32 {
    // FNV-1a is only a torn-write detector; package authenticity is checked
    // by the Tauri updater before a candidate is staged.
    text.bytes().fold(0x811c9dc5u32, |h, b| {
        (h ^ b as u32).wrapping_mul(0x01000193)
    })
}

fn encode(state: &State) -> String {
    let body = format!(
        "generation={}\nactive={}\nprevious={}\npending={}\nattempts={}\n",
        state.generation, state.active, state.previous, state.pending, state.attempts
    );
    format!("checksum={:08x}\n{body}", hash(&body))
}

fn decode(text: &str) -> Option<State> {
    let mut checksum = None;
    let mut fields = std::collections::BTreeMap::new();
    for line in text.lines() {
        let (key, value) = line.split_once('=')?;
        if key == "checksum" {
            checksum = u32::from_str_radix(value, 16).ok();
        } else {
            fields.insert(key, value.to_string());
        }
    }
    let body = format!(
        "generation={}\nactive={}\nprevious={}\npending={}\nattempts={}\n",
        fields.get("generation")?,
        fields.get("active")?,
        fields.get("previous")?,
        fields.get("pending")?,
        fields.get("attempts")?
    );
    if checksum? != hash(&body) {
        return None;
    }
    let state = State {
        generation: fields.get("generation")?.parse().ok()?,
        active: fields.remove("active")?,
        previous: fields.remove("previous")?,
        pending: fields.remove("pending")?,
        attempts: fields.remove("attempts")?.parse().ok()?,
    };
    if state.active.is_empty() || state.attempts > 3 {
        return None;
    }
    Some(state)
}

fn state_paths(root: &Path) -> [PathBuf; 2] {
    [root.join("state.0"), root.join("state.1")]
}

fn read_state(root: &Path) -> Option<State> {
    state_paths(root)
        .into_iter()
        .filter_map(|p| fs::read_to_string(p).ok().and_then(|s| decode(&s)))
        .max_by_key(|s| s.generation)
}

fn write_state(root: &Path, state: &State) -> std::io::Result<()> {
    fs::create_dir_all(root)?;
    let slots = state_paths(root);
    let target = if slots[0].exists() && slots[1].exists() {
        let a = fs::read_to_string(&slots[0])
            .ok()
            .and_then(|s| decode(&s))
            .map(|s| s.generation)
            .unwrap_or(0);
        let b = fs::read_to_string(&slots[1])
            .ok()
            .and_then(|s| decode(&s))
            .map(|s| s.generation)
            .unwrap_or(0);
        if a <= b { &slots[0] } else { &slots[1] }
    } else if !slots[0].exists() {
        &slots[0]
    } else {
        &slots[1]
    };
    let tmp = target.with_extension("tmp");
    let bytes = encode(state);
    let mut file = File::create(&tmp)?;
    file.write_all(bytes.as_bytes())?;
    file.sync_all()?;
    drop(file);
    fs::rename(tmp, target)?;
    Ok(())
}

struct LauncherLock {
    path: PathBuf,
    _file: File,
}

impl Drop for LauncherLock {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

fn pid_is_running(pid: u32) -> bool {
    #[cfg(windows)]
    {
        let output = Command::new("tasklist")
            .args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"])
            .output();
        return output
            .ok()
            .map(|o| {
                let text = String::from_utf8_lossy(&o.stdout);
                text.contains(&format!("\"{pid}\""))
            })
            .unwrap_or(false);
    }
    #[cfg(not(windows))]
    {
        Command::new("kill")
            .args(["-0", &pid.to_string()])
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }
}

fn lock(root: &Path) -> LauncherLock {
    fs::create_dir_all(root).unwrap_or_else(|e| fail(&format!("create root: {e}")));
    let path = root.join("launcher.lock");
    for _ in 0..2 {
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                let _ = writeln!(file, "{}", std::process::id());
                let _ = file.sync_all();
                return LauncherLock { path, _file: file };
            }
            Err(_) => {
                let owner = fs::read_to_string(&path)
                    .ok()
                    .and_then(|s| s.lines().next()?.trim().parse::<u32>().ok());
                if owner.map(pid_is_running).unwrap_or(false) {
                    fail("another launcher instance owns the lock");
                }
                let _ = fs::remove_file(&path);
            }
        }
    }
    fail("unable to acquire launcher lock")
}

fn safe_component(value: &str) -> bool {
    !value.is_empty() && value != "." && value != ".." && !value.contains(['\\', '/', ':'])
}

fn spawn_app(root: &Path, version: &str, exe_name: &str) -> std::io::Result<Child> {
    if !safe_component(version) {
        return Err(std::io::Error::other("invalid version directory"));
    }
    let exe = root.join("versions").join(version).join(exe_name);
    let health = root.join(format!("health-{version}-{}.ok", std::process::id()));
    let _ = fs::remove_file(&health);
    Command::new(exe)
        .env("LUMORA_HEALTH_FILE", &health)
        .env("LUMORA_LAUNCHER_VERSION", version)
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
}

fn run_health(root: &Path, version: &str, exe_name: &str) -> bool {
    let mut child = match spawn_app(root, version, exe_name) {
        Ok(c) => c,
        Err(_) => return false,
    };
    let health = root.join(format!("health-{version}-{}.ok", std::process::id()));
    let start = Instant::now();
    while start.elapsed() < HEALTH_WAIT {
        if health.exists() {
            break;
        }
        if child.try_wait().ok().flatten().is_some() {
            return false;
        }
        thread::sleep(Duration::from_millis(50));
    }
    if !health.exists() {
        let _ = child.kill();
        let _ = child.wait();
        return false;
    }
    thread::sleep(HEALTH_GRACE);
    if child.try_wait().ok().flatten().is_some() {
        return false;
    }
    let hold = env::var("LUMORA_TEST_HOLD_AFTER_HEALTH_MS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    if hold > 0 {
        thread::sleep(Duration::from_millis(hold));
    }
    true
}

fn stage(root: &Path, candidate: &Path, version: &str, exe_name: &str) {
    if !safe_component(version) {
        fail("invalid candidate version");
    }
    let destination = root.join("versions").join(version);
    if destination.exists() {
        fail("version directory already exists");
    }
    fs::create_dir_all(&destination).unwrap_or_else(|e| fail(&format!("create version: {e}")));
    let source_exe = candidate.join(exe_name);
    fs::copy(&source_exe, destination.join(exe_name))
        .unwrap_or_else(|e| fail(&format!("stage candidate: {e}")));
    if env::var("LUMORA_TEST_FAIL_STAGE_AFTER_COPY").as_deref() == Ok("1") {
        fail("simulated disk-full while committing staged version");
    }
    let mut state = read_state(root).unwrap_or(State {
        generation: 0,
        active: "".into(),
        previous: "".into(),
        pending: "".into(),
        attempts: 0,
    });
    if state.active.is_empty() {
        fail("cannot stage without an active version");
    }
    state.generation += 1;
    state.previous = state.active.clone();
    state.pending = version.into();
    state.attempts = 0;
    write_state(root, &state).unwrap_or_else(|e| fail(&format!("persist pending update: {e}")));
    if let Some(ms) = env::var("LUMORA_TEST_HOLD_AFTER_PENDING_MS")
        .ok()
        .and_then(|v| v.parse().ok())
    {
        thread::sleep(Duration::from_millis(ms));
    }
}

fn main() {
    let mut args = env::args().skip(1);
    let root =
        PathBuf::from(args.next().unwrap_or_else(|| {
            fail("usage: launcher <root> <exe-name> [--stage <dir> <version>]")
        }));
    let exe_name = args
        .next()
        .unwrap_or_else(|| fail("missing executable name"));
    let _guard = lock(&root);
    let mut state = read_state(&root).unwrap_or_else(|| fail("no valid state slots"));
    if !state.pending.is_empty() {
        // An interrupted switch is never trusted. Keep the last known-good
        // version and clear the pending marker before attempting a launch.
        if state.attempts >= 3 {
            fail("update failed three times; manual repair required");
        }
        if state.previous.is_empty() {
            fail("pending update has no recoverable previous version; manual repair required");
        }
        state.generation += 1;
        state.active = state.previous.clone();
        state.pending.clear();
        state.attempts += 1;
        write_state(&root, &state)
            .unwrap_or_else(|e| fail(&format!("recover pending update: {e}")));
    }
    let mut staged_version = None;
    if args.next().as_deref() == Some("--stage") {
        let candidate = PathBuf::from(args.next().unwrap_or_else(|| fail("missing candidate")));
        let version = args
            .next()
            .unwrap_or_else(|| fail("missing candidate version"));
        stage(&root, &candidate, &version, &exe_name);
        state = read_state(&root).unwrap_or_else(|| fail("state disappeared after stage"));
        staged_version = Some(version);
    }
    let launch_version = staged_version.as_deref().unwrap_or(&state.active);
    if run_health(&root, launch_version, &exe_name) {
        if let Some(version) = staged_version {
            let mut committed = state.clone();
            committed.generation += 1;
            committed.active = version;
            committed.pending.clear();
            committed.attempts = 0;
            write_state(&root, &committed)
                .unwrap_or_else(|e| fail(&format!("persist active version: {e}")));
        }
        return;
    }
    if state.attempts >= 3 {
        fail("active version failed health check three times; manual repair required");
    }
    let mut rollback = state.clone();
    rollback.generation += 1;
    rollback.active = state.previous.clone();
    rollback.previous = state.active.clone();
    rollback.attempts += 1;
    rollback.pending.clear();
    write_state(&root, &rollback)
        .unwrap_or_else(|e| fail(&format!("persist health rollback: {e}")));
    if rollback.active.is_empty() || !run_health(&root, &rollback.active, &exe_name) {
        fail("active and rollback versions failed health check");
    }
}
