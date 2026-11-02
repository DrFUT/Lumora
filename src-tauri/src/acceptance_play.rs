//! Explicit debug-only acceptance trigger; never enables player discovery.
use std::{
    ffi::OsString,
    fs::{File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

pub(crate) struct Request {
    pub work: String,
    pub media: u64,
    pub log_directory: PathBuf,
    output: File,
    _locks: Vec<File>,
}

impl Request {
    pub fn record(&mut self, body: &serde_json::Value) -> Result<(), String> {
        serde_json::to_writer_pretty(&mut self.output, body).map_err(|e| e.to_string())?;
        self.output
            .write_all(b"\n")
            .and_then(|_| self.output.sync_all())
            .map_err(|e| e.to_string())
    }
}

pub(crate) fn prepare(
    args: &[OsString],
    env: impl Fn(&str) -> Option<OsString>,
    db: &Path,
    player_config: &Path,
) -> Result<Option<Request>, String> {
    let positions: Vec<_> = args
        .iter()
        .enumerate()
        .filter(|(_, a)| *a == "--lumora-acceptance-play")
        .map(|(i, _)| i)
        .collect();
    if positions.is_empty() {
        return Ok(None);
    }
    if positions.len() != 1 {
        return Err("acceptance: repeated trigger".into());
    }
    let i = positions[0];
    let values = args
        .get(i + 1..i + 4)
        .ok_or("acceptance: expected work, media ID and new result path")?;
    let work = values[0]
        .to_str()
        .ok_or("acceptance: invalid work ID")?
        .to_string();
    let media = values[1]
        .to_str()
        .and_then(|s| s.parse::<u64>().ok())
        .filter(|v| *v > 0)
        .ok_or("acceptance: invalid media ID")?;
    let (root, mut locks) = crate::player_policy::lock_path(
        &PathBuf::from(
            env("LUMORA_ACCEPTANCE_ROOT").ok_or("acceptance: explicit isolation root required")?,
        ),
        true,
    )?;
    let allowed = std::fs::canonicalize(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join(".rc-runtime"),
    )
    .map_err(|_| "acceptance: missing sandbox directory")?;
    if root == allowed || !root.starts_with(&allowed) {
        return Err(
            "acceptance: isolation root must be a dedicated directory under .rc-runtime".into(),
        );
    }
    let (log_directory, handles) = crate::player_policy::lock_path(&root.join("logs"), true)?;
    locks.extend(handles);
    for key in [
        "LUMORA_APP_DATA_DIR",
        "WEBVIEW2_USER_DATA_FOLDER",
        "APPDATA",
        "LOCALAPPDATA",
        "TEMP",
        "TMP",
    ] {
        let (path, handles) = crate::player_policy::lock_path(
            &PathBuf::from(env(key).ok_or_else(|| format!("acceptance: missing {key}"))?),
            true,
        )?;
        if path == root || !path.starts_with(&root) {
            return Err(format!("acceptance: {key} escapes isolation root"));
        }
        locks.extend(handles);
    }
    // File locks are released before SQLite writes; retain ancestor directory locks.
    let (database, _) = crate::player_policy::lock_path(db, false)?;
    if !database.starts_with(&root) {
        return Err("acceptance: database escapes isolation root".into());
    }
    let (config_parent, handles) = crate::player_policy::lock_path(
        player_config
            .parent()
            .ok_or("acceptance: invalid application config path")?,
        true,
    )?;
    if !config_parent.starts_with(&root) {
        return Err("acceptance: application config escapes isolation root".into());
    }
    locks.extend(handles);
    let strict: Vec<_> = args
        .windows(2)
        .filter(|v| v[0] == "--strict-player-config")
        .collect();
    if strict.len() != 1 {
        return Err("acceptance: one explicit strict-player config required".into());
    }
    let (strict_path, handles) =
        crate::player_policy::lock_path(&PathBuf::from(&strict[0][1]), false)?;
    if !strict_path.starts_with(&root) {
        return Err("acceptance: strict-player config escapes isolation root".into());
    }
    locks.extend(handles);
    let output = PathBuf::from(&values[2]);
    if !output.is_absolute() {
        return Err("acceptance: absolute result path required".into());
    }
    let (parent, handles) = crate::player_policy::lock_path(
        output.parent().ok_or("acceptance: invalid result path")?,
        true,
    )?;
    if !parent.starts_with(&root) {
        return Err("acceptance: result escapes isolation root".into());
    }
    locks.extend(handles);
    let output = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(output)
        .map_err(|_| "acceptance: result already exists or cannot be reserved")?;
    Ok(Some(Request {
        work,
        media,
        log_directory,
        output,
        _locks: locks,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn args(s: &[&str]) -> Vec<OsString> {
        s.iter().map(OsString::from).collect()
    }
    #[test]
    fn default_off_without_reading_environment() {
        assert!(
            prepare(
                &[],
                |_| panic!("must not read environment"),
                Path::new("unused"),
                Path::new("unused")
            )
            .unwrap()
            .is_none()
        );
    }
    #[test]
    fn incomplete_trigger_fails() {
        assert!(
            prepare(
                &args(&["--lumora-acceptance-play"]),
                |_| None,
                Path::new("unused"),
                Path::new("unused")
            )
            .is_err()
        );
    }
    #[test]
    fn explicit_isolation_required() {
        let error = prepare(
            &args(&["--lumora-acceptance-play", "movie:1", "1", "out.json"]),
            |_| None,
            Path::new("unused"),
            Path::new("unused"),
        )
        .err()
        .unwrap();
        assert!(error.contains("isolation root"));
    }
    #[test]
    fn invalid_identity_fails_before_io() {
        assert!(
            prepare(
                &args(&["--lumora-acceptance-play", "movie:1", "0", "out.json"]),
                |_| panic!("no I/O"),
                Path::new("unused"),
                Path::new("unused")
            )
            .is_err()
        );
    }
    #[test]
    fn repeated_trigger_fails_before_io() {
        assert!(
            prepare(
                &args(&[
                    "--lumora-acceptance-play",
                    "movie:1",
                    "1",
                    "out.json",
                    "--lumora-acceptance-play"
                ]),
                |_| panic!("no I/O"),
                Path::new("unused"),
                Path::new("unused")
            )
            .is_err()
        );
    }
    #[cfg(windows)]
    #[test]
    fn isolation_strict_config_and_output_are_enforced() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join(".rc-runtime")
            .join(format!(
                "acceptance-gate-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
        let root = base.join("run");
        let outside = base.join("outside");
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir(root.join("logs")).unwrap();
        let mut environment = std::collections::HashMap::new();
        environment.insert("LUMORA_ACCEPTANCE_ROOT", root.as_os_str().to_owned());
        for key in [
            "LUMORA_APP_DATA_DIR",
            "WEBVIEW2_USER_DATA_FOLDER",
            "APPDATA",
            "LOCALAPPDATA",
            "TEMP",
            "TMP",
        ] {
            let dir = root.join(key);
            std::fs::create_dir(&dir).unwrap();
            environment.insert(key, dir.into_os_string());
        }
        let player = root.join("LUMORA_APP_DATA_DIR/player.json");
        let db = root.join("db.sqlite");
        let strict = root.join("strict.json");
        let output = root.join("result.json");
        std::fs::write(&db, b"not opened as SQLite by this test").unwrap();
        std::fs::write(&strict, b"{}").unwrap();
        let mut argv = args(&["--strict-player-config"]);
        argv.push(strict.as_os_str().to_owned());
        argv.extend(args(&["--lumora-acceptance-play", "movie:1", "1"]));
        argv.push(output.as_os_str().to_owned());
        let run = |a: &[OsString], e: &std::collections::HashMap<&str, OsString>, d: &Path| {
            prepare(a, |key| e.get(key).cloned(), d, &player)
        };
        let mut escaped = environment.clone();
        escaped.insert("TEMP", outside.as_os_str().to_owned());
        assert!(run(&argv, &escaped, &db).err().unwrap().contains("escapes"));
        let no_strict = argv[2..].to_vec();
        assert!(
            run(&no_strict, &environment, &db)
                .err()
                .unwrap()
                .contains("strict-player")
        );
        let outside_db = outside.join("db.sqlite");
        std::fs::write(&outside_db, b"fixture").unwrap();
        assert!(
            run(&argv, &environment, &outside_db)
                .err()
                .unwrap()
                .contains("database escapes")
        );
        let mut relative = argv.clone();
        *relative.last_mut().unwrap() = "result.json".into();
        assert!(
            run(&relative, &environment, &db)
                .err()
                .unwrap()
                .contains("absolute result")
        );
        let mut request = run(&argv, &environment, &db).unwrap().unwrap();
        request.record(&serde_json::json!({"ok": true})).unwrap();
        drop(request);
        assert!(
            run(&argv, &environment, &db)
                .err()
                .unwrap()
                .contains("already exists")
        );
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&std::fs::read(&output).unwrap()).unwrap()
                ["ok"],
            true
        );
        // Remove only exact files and empty directories owned by this test.
        for file in [&output, &db, &strict, &outside_db] {
            std::fs::remove_file(file).unwrap();
        }
        for key in [
            "LUMORA_APP_DATA_DIR",
            "WEBVIEW2_USER_DATA_FOLDER",
            "APPDATA",
            "LOCALAPPDATA",
            "TEMP",
            "TMP",
        ] {
            std::fs::remove_dir(PathBuf::from(environment.get(key).unwrap())).unwrap();
        }
        std::fs::remove_dir(root.join("logs")).unwrap();
        for dir in [&root, &outside, &base] {
            std::fs::remove_dir(dir).unwrap();
        }
    }
}
