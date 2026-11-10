use super::*;
use std::cell::Cell;

// The test command embeds only our freshly compiled, reviewed, harmless Rust stub.
// There is no runtime PATH/env/default-player selection in these fixtures.
static STUB: std::sync::LazyLock<Vec<u8>> = std::sync::LazyLock::new(|| {
    let bytes = std::fs::read(
        option_env!("STRICT_PLAYER_TEST_STUB").expect("use the dedicated strict-player harness"),
    )
    .unwrap();
    assert_eq!(
        format!("{:x}", Sha256::digest(&bytes)),
        option_env!("STRICT_PLAYER_TEST_STUB_SHA256").expect("explicit fixture hash")
    );
    bytes
});

struct Fixture {
    root: PathBuf,
    config: PathBuf,
    exe: PathBuf,
    audit: PathBuf,
}

struct TestLogger;
impl log::Log for TestLogger {
    fn enabled(&self, _: &log::Metadata<'_>) -> bool {
        true
    }
    fn log(&self, record: &log::Record<'_>) {
        eprintln!("{} {}", record.level(), record.args());
    }
    fn flush(&self) {}
}
static LOGGER: TestLogger = TestLogger;
static INIT_LOGGER: std::sync::Once = std::sync::Once::new();

impl Fixture {
    fn new(label: &str) -> Self {
        INIT_LOGGER.call_once(|| {
            log::set_logger(&LOGGER).unwrap();
            log::set_max_level(log::LevelFilter::Info);
        });
        let root = PathBuf::from(
            option_env!("STRICT_PLAYER_TEST_ROOT").expect("dedicated test evidence root"),
        )
        .join(format!(
            "{label}-{}-{}",
            std::process::id(),
            NEXT_RUN.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir(&root).expect("exclusive test directory");
        let audit = root.join("audit");
        std::fs::create_dir(&audit).unwrap();
        let exe = root.join("harmless-stub.exe");
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&exe)
            .unwrap();
        file.write_all(&STUB).unwrap();
        Self {
            config: root.join("strict.json"),
            root,
            exe,
            audit,
        }
    }

    fn value(&self) -> serde_json::Value {
        serde_json::json!({"potplayerPath": self.exe, "expectedSha256": format!("{:x}", Sha256::digest(&*STUB)), "expectedDirectory": self.root, "auditDirectory": self.audit})
    }

    fn write(&self, value: serde_json::Value) {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&self.config)
            .unwrap();
        file.write_all(serde_json::to_string(&value).unwrap().as_bytes())
            .unwrap();
    }

    fn args(&self) -> Vec<OsString> {
        vec![FLAG.into(), self.config.clone().into_os_string()]
    }

    fn prepare(&self, calls: &Cell<usize>) -> Result<Option<PreparedPlayer>, String> {
        prepare(
            &self.root.join("never-read-production.json"),
            self.args(),
            |_| {
                calls.set(calls.get() + 1);
                Discover::NotFound
            },
        )
    }

    fn rejected(&self, expected: &str) {
        let calls = Cell::new(0);
        let result = self.prepare(&calls);
        assert_eq!(
            calls.get(),
            0,
            "strict path must never call registry/directory discovery"
        );
        match result {
            Err(message) => assert!(
                message.contains(expected),
                "{message:?} should contain {expected:?}"
            ),
            Ok(_) => panic!("unsafe acceptance of invalid strict config"),
        }
    }

    fn records(&self) -> Vec<serde_json::Value> {
        std::fs::read_dir(&self.audit)
            .unwrap()
            .map(|entry| {
                serde_json::from_slice(&std::fs::read(entry.unwrap().path()).unwrap()).unwrap()
            })
            .collect()
    }
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_missing_player_rejects_without_discovery() {
    let f = Fixture::new("missing");
    let mut v = f.value();
    v.as_object_mut().unwrap().remove("potplayerPath");
    f.write(v);
    f.rejected("potplayerPath");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_empty_player_rejects_without_discovery() {
    let f = Fixture::new("empty");
    let mut v = f.value();
    v["potplayerPath"] = "  ".into();
    f.write(v);
    f.rejected("potplayerPath");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_relative_player_rejects_without_discovery() {
    let f = Fixture::new("relative");
    let mut v = f.value();
    v["potplayerPath"] = "harmless-stub.exe".into();
    f.write(v);
    f.rejected("absolute");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_nonexistent_player_rejects_without_discovery() {
    let f = Fixture::new("nonexistent");
    let mut v = f.value();
    v["potplayerPath"] = serde_json::json!(f.root.join("missing.exe"));
    f.write(v);
    f.rejected("missing or inaccessible");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_directory_rejects_without_discovery() {
    let f = Fixture::new("directory");
    let directory = f.root.join("directory.exe");
    std::fs::create_dir(&directory).unwrap();
    let mut v = f.value();
    v["potplayerPath"] = serde_json::json!(directory);
    f.write(v);
    f.rejected("wrong file type");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_invalid_hash_rejects_without_discovery() {
    let f = Fixture::new("invalid-hash");
    let mut v = f.value();
    v["expectedSha256"] = "garbage".into();
    f.write(v);
    f.rejected("64 hex digits");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_missing_hash_baseline_rejects_without_discovery() {
    let f = Fixture::new("missing-hash");
    let mut v = f.value();
    v.as_object_mut().unwrap().remove("expectedSha256");
    f.write(v);
    f.rejected("baseline is required");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_wrong_hash_rejects_and_records_measured_identity() {
    let f = Fixture::new("wrong-hash");
    let mut v = f.value();
    v["expectedSha256"] = "0".repeat(64).into();
    f.write(v);
    f.rejected("SHA-256 mismatch");
    assert!(
        f.records()
            .iter()
            .any(|r| r["stage"] == "hash-mismatch"
                && r["details"]["executable"]["size"] == STUB.len())
    );
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_unreadable_config_rejects_without_discovery() {
    let f = Fixture::new("unreadable"); // missing file is a real read/open failure
    f.rejected("missing or inaccessible");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_malformed_config_rejects_without_discovery() {
    let f = Fixture::new("malformed");
    std::fs::write(&f.config, b"{ broken JSON").unwrap();
    f.rejected("invalid config");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_legacy_wrong_key_cannot_reenter_real_discovery() {
    let f = Fixture::new("legacy-key");
    let mut v = f.value();
    let path = v.as_object_mut().unwrap().remove("potplayerPath").unwrap();
    v["potplayer_path"] = path;
    f.write(v);
    f.rejected("invalid config");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn strict_flag_errors_do_not_call_discovery() {
    let f = Fixture::new("flag-errors");
    for args in [
        vec![FLAG.into()],
        vec![FLAG.into(), "relative.json".into()],
        vec![
            FLAG.into(),
            f.config.clone().into_os_string(),
            FLAG.into(),
            f.config.clone().into_os_string(),
        ],
        vec!["--strict-player-config=".into()],
        vec!["--strict-player".into()],
    ] {
        let calls = Cell::new(0);
        assert!(
            prepare(&f.config, args, |_| {
                calls.set(calls.get() + 1);
                Discover::NotFound
            })
            .is_err()
        );
        assert_eq!(calls.get(), 0);
    }
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn explicit_stub_launch_records_exact_path_hash_argv_and_handle_identity() {
    let f = Fixture::new("launch");
    f.write(f.value());
    let calls = Cell::new(0);
    let player = f.prepare(&calls).unwrap().unwrap();
    assert_eq!(calls.get(), 0);
    // A URL used only as argv data. The fixture neither opens media nor uses the network.
    let uri = "https://fixture.invalid/argv-only?literal=a&b=\"quoted\"";
    match player.launch(uri) {
        Launch::Started(mut child) => assert!(child.wait().unwrap().success()),
        Launch::Failed(message) => panic!("harmless stub failed: {message}"),
    }
    let records = f.records();
    let result = records.iter().find(|r| r["stage"] == "result").unwrap();
    assert_eq!(result["details"]["status"], "SPAWNED_IDENTITY_VERIFIED");
    assert_eq!(
        result["details"]["executable"]["path"],
        serde_json::json!(std::fs::canonicalize(&f.exe).unwrap())
    );
    assert_eq!(
        result["details"]["executable"]["sha256"],
        format!("{:x}", Sha256::digest(&*STUB))
    );
    assert_eq!(result["details"]["executable"]["size"], STUB.len());
    assert_eq!(result["details"]["args"], serde_json::json!([uri, "/new"]));
    assert!(
        result["details"]["process"]["created_100ns"]
            .as_u64()
            .unwrap()
            > 0
    );
    assert_eq!(result["details"]["parentPid"], std::process::id());
    assert!(
        result["windowOwnership"]
            .as_str()
            .unwrap()
            .starts_with("NOT VERIFIED")
    );
    assert!(
        result["details"]["cleanup"]
            .as_str()
            .unwrap()
            .starts_with("REFUSED")
    );
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn invalid_uri_does_not_spawn_and_retains_error_record() {
    let f = Fixture::new("invalid-uri");
    f.write(f.value());
    let player = f.prepare(&Cell::new(0)).unwrap().unwrap();
    assert!(matches!(
        player.launch("file:///C:/bad%zz"),
        Launch::Failed(_)
    ));
    let records = f.records();
    assert!(records.iter().any(|r| r["stage"] == "launch-error"));
    assert!(
        !records
            .iter()
            .any(|r| r["stage"] == "starting" || r["stage"] == "result")
    );
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn unavailable_audit_directory_fails_before_any_spawn_or_discovery() {
    let f = Fixture::new("bad-audit");
    let mut v = f.value();
    v["auditDirectory"] = serde_json::json!(f.root.join("not-created"));
    f.write(v);
    f.rejected("missing or inaccessible");
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn executable_cannot_be_rewritten_between_hash_and_spawn() {
    let f = Fixture::new("image-lock");
    f.write(f.value());
    let prepared = f.prepare(&Cell::new(0)).unwrap().unwrap();
    assert!(OpenOptions::new().write(true).open(&f.exe).is_err());
    assert!(std::fs::rename(&f.exe, f.root.join("replaced.exe")).is_err());
    drop(prepared);
    assert!(OpenOptions::new().write(true).open(&f.exe).is_ok());
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn junction_in_executable_ancestry_rejects_without_discovery() {
    let f = Fixture::new("junction");
    let target = f.root.join("owned-target");
    std::fs::create_dir(&target).unwrap();
    let link = f.root.join("owned-junction");
    // mklink only creates a junction between two directories owned by this fixture.
    // Inputs are generated, not user/media data; reject cmd metacharacters first.
    for path in [&link, &target] {
        assert!(
            !path
                .to_string_lossy()
                .chars()
                .any(|c| "&|<>^%\"\r\n".contains(c))
        );
    }
    let output = std::process::Command::new(r"C:\Windows\System32\cmd.exe")
        .args(["/D", "/C", "mklink", "/J"])
        .arg(&link)
        .arg(&target)
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "junction setup: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let linked_exe = target.join("stub.exe");
    std::fs::write(&linked_exe, &*STUB).unwrap();
    let mut value = f.value();
    value["potplayerPath"] = serde_json::json!(link.join("stub.exe"));
    f.write(value);
    f.rejected("reparse point");
    // Retained as evidence; no recursive cleanup traverses a junction.
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn invalid_pe_rejects_before_spawn_without_discovery() {
    let f = Fixture::new("invalid-image");
    // Deliberately invalid PE data; the policy must NEVER give it to CreateProcess.
    std::fs::write(&f.exe, b"not an executable image").unwrap();
    let mut value = f.value();
    value["expectedSha256"] = format!("{:x}", Sha256::digest(b"not an executable image")).into();
    f.write(value);
    f.rejected("not a supported PE image");
    assert!(
        !f.records()
            .iter()
            .any(|r| r["stage"] == "starting" || r["stage"] == "result")
    );
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn injected_spawn_failure_has_no_success_record_or_discovery_fallback() {
    let f = Fixture::new("spawn-error");
    f.write(f.value());
    let calls = Cell::new(0);
    let Some(PreparedPlayer::Strict(player)) = f.prepare(&calls).unwrap() else {
        panic!("strict policy required")
    };
    let spawn_calls = Cell::new(0);
    let result = player.launch_with("argv-only", |path, args| {
        spawn_calls.set(spawn_calls.get() + 1);
        assert_eq!(path, std::fs::canonicalize(&f.exe).unwrap());
        assert_eq!(args, &["argv-only", "/new"]);
        Launch::Failed("injected CreateProcess failure; no process created".into())
    });
    assert!(matches!(result, Launch::Failed(_)));
    assert_eq!(calls.get(), 0);
    assert_eq!(spawn_calls.get(), 1);
    assert!(f.records().iter().any(|r| r["stage"] == "launch-error"));
    assert!(!f.records().iter().any(|r| r["stage"] == "result"));
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn pre_spawn_audit_failure_refuses_to_call_spawn() {
    let f = Fixture::new("audit-error");
    f.write(f.value());
    let Some(PreparedPlayer::Strict(player)) = f.prepare(&Cell::new(0)).unwrap() else {
        panic!("strict policy required")
    };
    // A unique owned path collision simulates inability to persist the start record.
    std::fs::create_dir(
        f.audit
            .join(format!("{}-starting.json", player.audit.run_id)),
    )
    .unwrap();
    let result = player.launch_with("argv-only", |_, _| panic!("audit failure must block spawn"));
    assert!(matches!(result, Launch::Failed(_)));
}

fn process() -> ProcessIdentity {
    ProcessIdentity {
        run_id: "this-run".into(),
        pid: 100,
        parent_pid: 99,
        created_100ns: Some(123),
        executable: PathBuf::from(r"C:\fixture\harmless-stub.exe"),
        requested_args: vec!["argv-only".into(), "/new".into()],
    }
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn same_path_preexisting_process_is_not_owned_by_this_run() {
    let recorded = process();
    let mut existing = recorded.clone();
    existing.run_id = "earlier-run".into();
    assert_eq!(
        cleanup_refusal(&recorded, &existing),
        "REFUSED: run ID mismatch"
    );
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn cleanup_refuses_pid_creation_path_args_and_parent_mismatches() {
    let recorded = process();
    let mut changed = recorded.clone();
    changed.pid += 1;
    assert_eq!(
        cleanup_refusal(&recorded, &changed),
        "REFUSED: PID mismatch"
    );
    changed = recorded.clone();
    changed.created_100ns = Some(124);
    assert!(cleanup_refusal(&recorded, &changed).contains("creation time"));
    changed = recorded.clone();
    changed.created_100ns = None;
    assert!(cleanup_refusal(&recorded, &changed).contains("creation time"));
    changed = recorded.clone();
    changed.executable = PathBuf::from(r"C:\other\harmless-stub.exe");
    assert!(cleanup_refusal(&recorded, &changed).contains("executable mismatch"));
    changed = recorded.clone();
    changed.requested_args.push("different".into());
    assert!(cleanup_refusal(&recorded, &changed).contains("arguments mismatch"));
    changed = recorded.clone();
    changed.parent_pid += 1;
    assert!(cleanup_refusal(&recorded, &changed).contains("parent mismatch"));
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn even_matching_child_identity_cannot_authorize_window_cleanup() {
    let p = process();
    assert!(cleanup_refusal(&p, &p).contains("window ownership NOT VERIFIED"));
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn cleanup_policy_has_no_termination_or_name_wide_command_path() {
    // Structural guard supplements behavioral refusal tests; no killer is injected or reachable.
    let source = include_str!("player_policy.rs");
    for forbidden in [
        "taskkill",
        "Stop-Process",
        ".kill(",
        "TerminateProcess",
        "Command::new(",
    ] {
        assert!(
            !source.contains(forbidden),
            "unexpected termination/alternate-launch primitive: {forbidden}"
        );
    }
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn default_policy_keeps_manual_selection_and_original_adapter_arguments() {
    let f = Fixture::new("default");
    f.write(serde_json::json!({"potplayerPath": f.exe}));
    let calls = Cell::new(0);
    let prepared = prepare(&f.config, Vec::<OsString>::new(), |manual| {
        calls.set(calls.get() + 1);
        assert_eq!(manual, Some(f.exe.as_path()));
        crate::player::PotPlayerAdapter::discover_with_parts(manual, &[], false)
    })
    .unwrap()
    .unwrap();
    assert_eq!(calls.get(), 1);
    assert!(matches!(&prepared, PreparedPlayer::Default(_)));
    match prepared.launch("https://fixture.invalid/argv-only") {
        Launch::Started(mut child) => assert!(child.wait().unwrap().success()),
        Launch::Failed(message) => panic!("default harmless fixture failed: {message}"),
    }
    assert_eq!(std::fs::read_dir(&f.audit).unwrap().count(), 0);
    assert_eq!(
        PlayerAdapter::active()
            .launch_args("file:///C:/a%20b.mp4")
            .unwrap(),
        vec!["C:\\a b.mp4", "/new"]
    );
}

#[test]
#[ignore = "requires explicit harmless fixture and isolated evidence root; use strict-player harness"]
fn default_policy_still_passes_missing_or_malformed_config_to_discovery() {
    let f = Fixture::new("default-fallback");
    for malformed in [false, true] {
        if malformed {
            std::fs::write(&f.config, b"{bad").unwrap();
        }
        let calls = Cell::new(0);
        let result = prepare(&f.config, Vec::<OsString>::new(), |manual| {
            calls.set(calls.get() + 1);
            assert!(manual.is_none());
            Discover::NotFound
        })
        .unwrap();
        assert!(result.is_none());
        assert_eq!(calls.get(), 1);
    }
}
