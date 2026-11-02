//! Small Windows process used only by the isolated launcher recovery tests.
//! It has no access to Lumora data and is never packaged into the product.
use std::env;
use std::fs::OpenOptions;
use std::io::Write;
use std::thread;
use std::time::Duration;

fn main() {
    let mode = env::var("LUMORA_FIXTURE_MODE").unwrap_or_else(|_| "healthy".into());
    let version = env::var("LUMORA_LAUNCHER_VERSION").unwrap_or_default();
    let candidate_fault = version == "1.0.1";
    if mode == "crash" || (candidate_fault && mode == "candidate-crash") {
        std::process::exit(42);
    }
    let health = env::var("LUMORA_HEALTH_FILE").ok();
    if let Ok(version) = env::var("LUMORA_LAUNCHER_VERSION") {
        if let Ok(cwd) = env::current_dir() {
            let pid_path = cwd.join(format!("fixture-{version}-{}.pid", std::process::id()));
            let _ = std::fs::write(pid_path, std::process::id().to_string());
        }
    }
    if mode != "timeout" && !(candidate_fault && mode == "candidate-timeout") {
        if let Some(path) = health {
            if let Ok(mut file) = OpenOptions::new()
                .create(true)
                .write(true)
                .truncate(true)
                .open(path)
            {
                let _ = writeln!(file, "healthy\npid={}", std::process::id());
                let _ = file.sync_all();
            }
        }
    }
    if mode == "crash-after-health" || (candidate_fault && mode == "candidate-crash-after-health") {
        std::process::exit(43);
    }
    loop {
        thread::sleep(Duration::from_millis(100));
    }
}
