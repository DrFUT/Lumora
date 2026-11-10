//! Process and adapter metrics for the existing c01 Cinema Info fields.
use serde_json::{Value, json};
use std::{
    ffi::OsStr,
    io::Read,
    process::{Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

fn cpu_percent(before: Duration, now: Duration, elapsed: Duration) -> Option<f64> {
    let delta = now.checked_sub(before)?.as_secs_f64();
    Some((delta / elapsed.as_secs_f64().max(0.001) * 100.0).clamp(0.0, 100.0))
}
fn parse_gpu(csv: &str) -> Option<[f64; 3]> {
    let values = csv
        .lines()
        .next()?
        .split(',')
        .take(3)
        .map(|v| v.trim().parse::<f64>().ok())
        .collect::<Option<Vec<_>>>()?;
    let [gpu, used, total]: [f64; 3] = values.try_into().ok()?;
    if !gpu.is_finite()
        || !used.is_finite()
        || !total.is_finite()
        || !(0.0..=100.0).contains(&gpu)
        || used < 0.0
        || total <= 0.0
        || used > total
    {
        return None;
    }
    Some([gpu, used, total])
}

#[cfg(windows)]
fn process_cpu() -> Option<Duration> {
    use std::ffi::c_void;
    #[repr(C)]
    #[derive(Default)]
    struct FileTime {
        low: u32,
        high: u32,
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetCurrentProcess() -> *mut c_void;
        fn GetProcessTimes(
            process: *mut c_void,
            creation: *mut FileTime,
            exit: *mut FileTime,
            kernel: *mut FileTime,
            user: *mut FileTime,
        ) -> i32;
    }
    let (mut creation, mut exit, mut kernel, mut user) = (
        FileTime::default(),
        FileTime::default(),
        FileTime::default(),
        FileTime::default(),
    );
    if unsafe {
        GetProcessTimes(
            GetCurrentProcess(),
            &mut creation,
            &mut exit,
            &mut kernel,
            &mut user,
        )
    } == 0
    {
        return None;
    }
    let ticks = |v: FileTime| (u64::from(v.high) << 32) | u64::from(v.low);
    Some(Duration::from_nanos(
        ticks(kernel).checked_add(ticks(user))?.checked_mul(100)?,
    ))
}
#[cfg(not(windows))]
fn process_cpu() -> Option<Duration> {
    None
}

/// The c01 nvidia-smi probe is bounded and runs only on the metrics worker.
/// Windows console creation is disabled; GPU0 is adapter-wide, never mpv-only.
fn probe_gpu(program: &OsStr, args: &[&str], cancel: &AtomicBool) -> Option<[f64; 3]> {
    let mut command = Command::new(program);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command.spawn().ok()?;
    let started = Instant::now();
    let success = loop {
        if cancel.load(Ordering::Acquire) || started.elapsed() >= Duration::from_millis(250) {
            let _ = child.kill();
            let _ = child.wait();
            return None;
        }
        match child.try_wait() {
            Ok(Some(status)) => break status.success(),
            Ok(None) => thread::sleep(Duration::from_millis(5)),
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    };
    let _ = child.wait();
    if !success {
        return None;
    }
    let mut csv = String::new();
    child
        .stdout
        .take()?
        .take(4096)
        .read_to_string(&mut csv)
        .ok()?;
    parse_gpu(&csv)
}
fn unavailable() -> Value {
    json!({"cpu_percent":null,"cpu_source":"unavailable","cpu_pid":std::process::id(),"gpu_percent":null,"vram_used_mb":null,"vram_total_mb":null,"gpu_source":"unavailable","vram_source":"unavailable"})
}

/// Owned by the in-process mpv actor. sample() reads a cache and never executes
/// a process or waits for GPU telemetry; Drop cancels, reaps and joins the worker.
pub struct Metrics {
    cache: Arc<Mutex<Value>>,
    cancel: Arc<AtomicBool>,
    wake: mpsc::Sender<()>,
    worker: Option<JoinHandle<()>>,
}
impl Metrics {
    pub fn new() -> Self {
        let cache = Arc::new(Mutex::new(unavailable()));
        let cancel = Arc::new(AtomicBool::new(false));
        let (wake, rx) = mpsc::channel();
        let output = cache.clone();
        let stopped = cancel.clone();
        let worker=thread::Builder::new().name("lumora-native-metrics".into()).spawn(move||{
   let mut before=process_cpu();let mut wall=Instant::now();
   while !stopped.load(Ordering::Acquire){
    let now=process_cpu();let elapsed=wall.elapsed();wall=Instant::now();
    let cpu=before.zip(now).and_then(|(old,new)|cpu_percent(old,new,elapsed));before=now;
    let gpu=probe_gpu(OsStr::new("nvidia-smi"),&["--query-gpu=utilization.gpu,memory.used,memory.total","--format=csv,noheader,nounits"],&stopped);
    let value=json!({"cpu_percent":cpu,"cpu_source":if cpu.is_some(){"lumora-process"}else{"unavailable"},"cpu_pid":std::process::id(),"gpu_percent":gpu.map(|v|v[0]),"vram_used_mb":gpu.map(|v|v[1]),"vram_total_mb":gpu.map(|v|v[2]),"gpu_source":if gpu.is_some(){"nvidia-smi-gpu0"}else{"unavailable"},"vram_source":if gpu.is_some(){"nvidia-smi-gpu0"}else{"unavailable"}});
    if let Ok(mut slot)=output.lock(){*slot=value;}
    if rx.recv_timeout(Duration::from_millis(800))!=Err(mpsc::RecvTimeoutError::Timeout){break;}
   }
  }).ok();
        Self {
            cache,
            cancel,
            wake,
            worker,
        }
    }
    pub fn sample(&self) -> Value {
        self.cache
            .try_lock()
            .map(|value| value.clone())
            .unwrap_or_else(|_| unavailable())
    }
}
impl Default for Metrics {
    fn default() -> Self {
        Self::new()
    }
}
impl Drop for Metrics {
    fn drop(&mut self) {
        self.cancel.store(true, Ordering::Release);
        let _ = self.wake.send(());
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn process_cpu_uses_elapsed_process_time_with_c01_clamp() {
        assert_eq!(
            cpu_percent(
                Duration::from_secs(1),
                Duration::from_millis(1250),
                Duration::from_secs(1)
            ),
            Some(25.0)
        );
        assert_eq!(
            cpu_percent(
                Duration::ZERO,
                Duration::from_secs(3),
                Duration::from_secs(1)
            ),
            Some(100.0)
        );
        assert_eq!(
            cpu_percent(
                Duration::from_secs(2),
                Duration::from_secs(1),
                Duration::from_secs(1)
            ),
            None
        );
    }
    #[test]
    fn nvidia_first_gpu_fields_retain_percent_and_megabyte_units() {
        assert_eq!(
            parse_gpu("37, 512, 8192\r\n12, 100, 4096\r\n"),
            Some([37.0, 512.0, 8192.0])
        );
        for csv in [
            "",
            "N/A, 30, 4096",
            "NaN, 30, 4096",
            "101, 1, 4096",
            "4, -1, 4096",
            "4, 4097, 4096",
        ] {
            assert_eq!(parse_gpu(csv), None, "{csv}");
        }
    }
    #[test]
    fn real_process_cpu_clock_is_monotonic_for_this_pid() {
        let first = process_cpu().expect("GetProcessTimes for current Lumora process");
        let start = Instant::now();
        while start.elapsed() < Duration::from_millis(20) {
            std::hint::black_box((1u64..100).sum::<u64>());
        }
        let second = process_cpu().unwrap();
        assert!(second >= first);
        let value = Metrics::new().sample();
        assert_eq!(value["cpu_pid"], std::process::id());
    }
    #[test]
    fn slow_gpu_process_is_terminated_within_the_probe_deadline() {
        let start = Instant::now();
        let value = probe_gpu(
            OsStr::new("powershell.exe"),
            &[
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "Start-Sleep -Seconds 30",
            ],
            &AtomicBool::new(false),
        );
        assert_eq!(value, None);
        assert!(start.elapsed() < Duration::from_secs(2));
    }
    #[test]
    fn cached_samples_and_disposal_do_not_wait_for_next_telemetry_interval() {
        let start = Instant::now();
        let metrics = Metrics::new();
        for _ in 0..100 {
            let value = metrics.sample();
            assert_eq!(value["cpu_pid"], std::process::id());
        }
        drop(metrics);
        assert!(start.elapsed() < Duration::from_secs(2));
    }
}
