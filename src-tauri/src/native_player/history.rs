//! Existing Integration IPC v1 transaction, using Windows system SQLite.
//! Catalog service owns schema upgrades; this module never creates tables.
use serde_json::{Value, json};
use std::{
    ffi::{CStr, CString, c_char, c_int, c_void},
    ptr,
    time::{SystemTime, UNIX_EPOCH},
};
type Db = *mut c_void;
type Stmt = *mut c_void;
#[link(name = "kernel32")]
unsafe extern "system" {
    fn LoadLibraryExW(path: *const u16, file: *mut c_void, flags: u32) -> *mut c_void;
    fn GetProcAddress(module: *mut c_void, name: *const c_char) -> *mut c_void;
    fn FreeLibrary(module: *mut c_void) -> i32;
}
struct Api {
    module: *mut c_void,
    open: unsafe extern "C" fn(*const c_char, *mut Db, c_int, *const c_char) -> c_int,
    close: unsafe extern "C" fn(Db) -> c_int,
    errmsg: unsafe extern "C" fn(Db) -> *const c_char,
    prepare: unsafe extern "C" fn(Db, *const c_char, c_int, *mut Stmt, *mut *const c_char) -> c_int,
    step: unsafe extern "C" fn(Stmt) -> c_int,
    finalize: unsafe extern "C" fn(Stmt) -> c_int,
    bind_null: unsafe extern "C" fn(Stmt, c_int) -> c_int,
    bind_int: unsafe extern "C" fn(Stmt, c_int, i64) -> c_int,
    bind_double: unsafe extern "C" fn(Stmt, c_int, f64) -> c_int,
    bind_text: unsafe extern "C" fn(Stmt, c_int, *const c_char, c_int, isize) -> c_int,
    col_count: unsafe extern "C" fn(Stmt) -> c_int,
    col_name: unsafe extern "C" fn(Stmt, c_int) -> *const c_char,
    col_type: unsafe extern "C" fn(Stmt, c_int) -> c_int,
    col_int: unsafe extern "C" fn(Stmt, c_int) -> i64,
    col_double: unsafe extern "C" fn(Stmt, c_int) -> f64,
    col_text: unsafe extern "C" fn(Stmt, c_int) -> *const c_char,
    last_id: unsafe extern "C" fn(Db) -> i64,
}
impl Api {
    fn load() -> Result<Self, String> {
        // Restrict the DLL search to System32.
        let name: Vec<u16> = "winsqlite3.dll\0".encode_utf16().collect();
        let module = unsafe { LoadLibraryExW(name.as_ptr(), ptr::null_mut(), 0x800) };
        if module.is_null() {
            return Err("system_sqlite_load_failed".into());
        }
        macro_rules! sym {
            ($name:literal,$ty:ty) => {{
                let p = unsafe { GetProcAddress(module, concat!($name, "\0").as_ptr().cast()) };
                if p.is_null() {
                    unsafe { FreeLibrary(module) };
                    return Err(concat!("system_sqlite_export_missing:", $name).into());
                }
                unsafe { std::mem::transmute::<*mut c_void, $ty>(p) }
            }};
        }
        Ok(Self {
            module,
            open: sym!(
                "sqlite3_open_v2",
                unsafe extern "C" fn(*const c_char, *mut Db, c_int, *const c_char) -> c_int
            ),
            close: sym!("sqlite3_close_v2", unsafe extern "C" fn(Db) -> c_int),
            errmsg: sym!("sqlite3_errmsg", unsafe extern "C" fn(Db) -> *const c_char),
            prepare: sym!(
                "sqlite3_prepare_v2",
                unsafe extern "C" fn(
                    Db,
                    *const c_char,
                    c_int,
                    *mut Stmt,
                    *mut *const c_char,
                ) -> c_int
            ),
            step: sym!("sqlite3_step", unsafe extern "C" fn(Stmt) -> c_int),
            finalize: sym!("sqlite3_finalize", unsafe extern "C" fn(Stmt) -> c_int),
            bind_null: sym!(
                "sqlite3_bind_null",
                unsafe extern "C" fn(Stmt, c_int) -> c_int
            ),
            bind_int: sym!(
                "sqlite3_bind_int64",
                unsafe extern "C" fn(Stmt, c_int, i64) -> c_int
            ),
            bind_double: sym!(
                "sqlite3_bind_double",
                unsafe extern "C" fn(Stmt, c_int, f64) -> c_int
            ),
            bind_text: sym!(
                "sqlite3_bind_text",
                unsafe extern "C" fn(Stmt, c_int, *const c_char, c_int, isize) -> c_int
            ),
            col_count: sym!("sqlite3_column_count", unsafe extern "C" fn(Stmt) -> c_int),
            col_name: sym!(
                "sqlite3_column_name",
                unsafe extern "C" fn(Stmt, c_int) -> *const c_char
            ),
            col_type: sym!(
                "sqlite3_column_type",
                unsafe extern "C" fn(Stmt, c_int) -> c_int
            ),
            col_int: sym!(
                "sqlite3_column_int64",
                unsafe extern "C" fn(Stmt, c_int) -> i64
            ),
            col_double: sym!(
                "sqlite3_column_double",
                unsafe extern "C" fn(Stmt, c_int) -> f64
            ),
            col_text: sym!(
                "sqlite3_column_text",
                unsafe extern "C" fn(Stmt, c_int) -> *const c_char
            ),
            last_id: sym!("sqlite3_last_insert_rowid", unsafe extern "C" fn(Db) -> i64),
        })
    }
}
impl Drop for Api {
    fn drop(&mut self) {
        unsafe { FreeLibrary(self.module) };
    }
}
pub struct History {
    api: Api,
    db: Db,
}
// Only exclusive actor ownership crosses threads; no pointers escape.
unsafe impl Send for History {}
impl Drop for History {
    fn drop(&mut self) {
        unsafe { (self.api.close)(self.db) };
    }
}
impl History {
    pub fn open(path: &str) -> Result<Self, String> {
        let api = Api::load()?;
        let path = CString::new(path).map_err(|_| "invalid_database_path")?;
        let mut db = ptr::null_mut();
        // READWRITE | FULLMUTEX, no CREATE: never create an unintended user DB.
        let rc = unsafe { (api.open)(path.as_ptr(), &mut db, 2 | 0x10000, ptr::null()) };
        if rc != 0 {
            let error = if db.is_null() {
                "sqlite_open_failed".into()
            } else {
                unsafe { CStr::from_ptr((api.errmsg)(db)) }
                    .to_string_lossy()
                    .into_owned()
            };
            if !db.is_null() {
                unsafe { (api.close)(db) };
            }
            return Err(error);
        }
        let mut h = Self { api, db };
        for sql in [
            "PRAGMA foreign_keys=ON",
            "PRAGMA busy_timeout=1000",
            "PRAGMA journal_mode=WAL",
            "PRAGMA synchronous=NORMAL",
        ] {
            h.sql(sql, &[])?;
        }
        h.sql(
            "SELECT event_id,canonical_json FROM lumora_player_event LIMIT 0",
            &[],
        )?;
        Ok(h)
    }
    fn error(&self) -> String {
        unsafe { CStr::from_ptr((self.api.errmsg)(self.db)) }
            .to_string_lossy()
            .into_owned()
    }
    fn sql(&mut self, sql: &str, args: &[Value]) -> Result<Option<Value>, String> {
        let text = CString::new(sql).map_err(|_| "invalid_sql")?;
        let mut stmt = ptr::null_mut();
        if unsafe { (self.api.prepare)(self.db, text.as_ptr(), -1, &mut stmt, ptr::null_mut()) }
            != 0
        {
            return Err(self.error());
        }
        struct Guard<'a>(&'a Api, Stmt);
        impl Drop for Guard<'_> {
            fn drop(&mut self) {
                unsafe { (self.0.finalize)(self.1) };
            }
        }
        let _guard = Guard(&self.api, stmt);
        for (i, arg) in args.iter().enumerate() {
            let i = i as c_int + 1;
            let rc = unsafe {
                match arg {
                    Value::Null => (self.api.bind_null)(stmt, i),
                    Value::String(s) => {
                        (self.api.bind_text)(stmt, i, s.as_ptr().cast(), s.len() as c_int, -1)
                    } // SQLITE_TRANSIENT
                    Value::Number(n) => {
                        if let Some(v) = n.as_i64() {
                            (self.api.bind_int)(stmt, i, v)
                        } else {
                            (self.api.bind_double)(stmt, i, n.as_f64().ok_or("invalid_sql_number")?)
                        }
                    }
                    _ => return Err("invalid_sql_parameter".into()),
                }
            };
            if rc != 0 {
                return Err(self.error());
            }
        }
        let rc = unsafe { (self.api.step)(stmt) };
        if rc == 101 {
            return Ok(None);
        }
        if rc != 100 {
            return Err(self.error());
        }
        let mut row = serde_json::Map::new();
        for i in 0..unsafe { (self.api.col_count)(stmt) } {
            let name = unsafe { CStr::from_ptr((self.api.col_name)(stmt, i)) }
                .to_string_lossy()
                .into_owned();
            let value = unsafe {
                match (self.api.col_type)(stmt, i) {
                    1 => json!((self.api.col_int)(stmt, i)),
                    2 => json!((self.api.col_double)(stmt, i)),
                    3 => json!(CStr::from_ptr((self.api.col_text)(stmt, i)).to_string_lossy()),
                    _ => Value::Null,
                }
            };
            row.insert(name, value);
        }
        Ok(Some(Value::Object(row)))
    }
    pub fn record(&mut self, e: &Value) -> Result<Value, String> {
        validate(e).map_err(|_| "invalid_player_event".to_string())?;
        let c = &e["context"];
        let context = js_json(&json!([
            c["work_id"],
            c["work_kind"],
            c["media_file_id"],
            c["episode_id"]
        ]));
        let mut payload: Vec<_> = e["payload"].as_object().unwrap().iter().collect();
        payload.sort_by(|a, b| a.0.cmp(b.0));
        let pairs: Vec<Value> = payload.into_iter().map(|(k, v)| json!([k, v])).collect();
        let canonical = js_json(&json!([
            e["schemaVersion"],
            e["event_id"],
            e["session_id"],
            e["sequence"],
            e["occurred_at"],
            context,
            e["type"],
            pairs
        ]));
        self.sql("BEGIN IMMEDIATE", &[])?;
        match self.record_inner(e, &context, &canonical) {
            Ok(receipt) => match self.sql("COMMIT", &[]) {
                Ok(_) => Ok(receipt),
                Err(error) => {
                    let _ = self.sql("ROLLBACK", &[]);
                    Err(error)
                }
            },
            Err(error) => {
                let _ = self.sql("ROLLBACK", &[]);
                Err(error)
            }
        }
    }
    fn record_inner(&mut self, e: &Value, context: &str, canonical: &str) -> Result<Value, String> {
        let id = &e["event_id"];
        let sid = &e["session_id"];
        let c = &e["context"];
        let kind = e["type"].as_str().unwrap();
        let p = &e["payload"];
        if let Some(prior) = self.sql(
            "SELECT canonical_json FROM lumora_player_event WHERE event_id=?",
            &[id.clone()],
        )? {
            if prior["canonical_json"] != canonical {
                return Err("player_event_id_conflict".into());
            }
            return Ok(json!({"status":"duplicate","event_id":id}));
        }
        let identity=self.sql("SELECT m.work_id,m.episode_id,w.kind,w.deleted_at,e.work_id AS episode_work_id FROM media_file m JOIN work w ON w.id=m.work_id LEFT JOIN episode e ON e.id=m.episode_id WHERE m.id=?",&[c["media_file_id"].clone()])?;
        let good = identity.as_ref().is_some_and(|r| {
            r["deleted_at"].is_null()
                && same_number(&r["work_id"], &c["work_id"])
                && same_number(&r["episode_id"], &c["episode_id"])
                && r["kind"] == c["work_kind"]
                && (c["episode_id"].is_null() || same_number(&r["episode_work_id"], &c["work_id"]))
        });
        if !good {
            return Err("playback_identity_conflict".into());
        }
        let mut session = self.sql(
            "SELECT * FROM lumora_player_session WHERE session_id=?",
            &[sid.clone()],
        )?;
        if session.is_none() {
            if e["sequence"].as_f64() != Some(1.0)
                || kind != "stateChanged"
                || p["state"] != "opening"
            {
                return Err("player_session_sequence_missing_open".into());
            }
            self.sql(
                "UPDATE lumora_player_session SET active=0 WHERE active=1",
                &[],
            )?;
            self.sql(
                "INSERT INTO lumora_player_session(session_id,context_json,sequence) VALUES(?,?,0)",
                &[sid.clone(), json!(context)],
            )?;
            session = self.sql(
                "SELECT * FROM lumora_player_session WHERE session_id=?",
                &[sid.clone()],
            )?;
        }
        let session = session.ok_or("player_session_missing")?;
        if session["active"].as_i64() == Some(0) {
            return Err("stale_player_session".into());
        }
        if session["context_json"] != context {
            return Err("player_session_identity_conflict".into());
        }
        if session["terminal"].as_i64() != Some(0) {
            return Err("terminal_player_session".into());
        }
        if e["sequence"].as_f64() != Some(session["sequence"].as_f64().unwrap_or(0.0) + 1.0) {
            return Err("player_event_sequence_conflict".into());
        }
        if let Some(state) = self.sql(
            "SELECT work_id,episode_id FROM playback_state WHERE media_file_id=?",
            &[c["media_file_id"].clone()],
        )? {
            if !same_number(&state["work_id"], &c["work_id"])
                || !same_number(&state["episode_id"], &c["episode_id"])
            {
                return Err("playback_state_identity_conflict".into());
            }
        }
        if kind == "started" {
            if !session["history_id"].is_null() {
                return Err("player_session_already_started".into());
            }
            self.upsert(c, &json!(0), &Value::Null, &p["played_at"])?;
            self.sql("INSERT INTO play_history(media_file_id,work_id,episode_id,started_at,ended_at,position_from,position_to,duration_sec,player,completed,created_at) VALUES(?,?,?,?,NULL,0,NULL,NULL,'lumora-player',0,?)",&[c["media_file_id"].clone(),c["work_id"].clone(),c["episode_id"].clone(),p["played_at"].clone(),json!(now())])?;
            let history_id = unsafe { (self.api.last_id)(self.db) };
            self.sql("UPDATE playback_state SET play_count=play_count+1,updated_at=? WHERE media_file_id=?",&[json!(now()),c["media_file_id"].clone()])?;
            self.sql(
                "UPDATE lumora_player_session SET started_at=?,history_id=? WHERE session_id=?",
                &[p["played_at"].clone(), json!(history_id), sid.clone()],
            )?;
        }
        if kind == "progress" {
            if session["history_id"].is_null() {
                return Err("player_progress_before_started".into());
            }
            self.upsert(
                c,
                &p["position_sec"],
                &p["duration_sec"],
                &session["started_at"],
            )?;
        }
        if kind == "ended" && !session["history_id"].is_null() {
            self.sql(
                "UPDATE playback_state SET completed=1,updated_at=? WHERE media_file_id=?",
                &[json!(now()), c["media_file_id"].clone()],
            )?;
        }
        self.sql(
            "INSERT INTO lumora_player_event VALUES(?,?,?,?,?)",
            &[
                id.clone(),
                sid.clone(),
                e["sequence"].clone(),
                json!(canonical),
                json!(now()),
            ],
        )?;
        self.sql(
            "UPDATE lumora_player_session SET sequence=?,terminal=? WHERE session_id=?",
            &[
                e["sequence"].clone(),
                json!(if ["ended", "stopped", "error"].contains(&kind) {
                    1
                } else {
                    0
                }),
                sid.clone(),
            ],
        )?;
        Ok(json!({"status":"accepted","event_id":id}))
    }
    fn upsert(
        &mut self,
        c: &Value,
        position: &Value,
        duration: &Value,
        at: &Value,
    ) -> Result<(), String> {
        self.sql("INSERT INTO playback_state(media_file_id,work_id,episode_id,position_sec,duration_sec,completed,play_count,last_played_at,player,confidence,updated_at) VALUES(?,?,?,?,?,0,0,?,'lumora-player','exact',?) ON CONFLICT(media_file_id) DO UPDATE SET position_sec=excluded.position_sec,duration_sec=COALESCE(excluded.duration_sec,playback_state.duration_sec),completed=excluded.completed,player=excluded.player,confidence=excluded.confidence,last_played_at=COALESCE(excluded.last_played_at,playback_state.last_played_at),updated_at=excluded.updated_at",&[c["media_file_id"].clone(),c["work_id"].clone(),c["episode_id"].clone(),position.clone(),duration.clone(),at.clone(),json!(now())])?;
        Ok(())
    }
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}
fn same_number(a: &Value, b: &Value) -> bool {
    if a.is_null() || b.is_null() {
        a.is_null() && b.is_null()
    } else {
        a.as_f64() == b.as_f64()
    }
}
fn keys(v: &Value, names: &[&str]) -> bool {
    v.as_object()
        .is_some_and(|m| m.len() == names.len() && names.iter().all(|k| m.contains_key(*k)))
}
fn positive(v: &Value) -> bool {
    v.as_f64()
        .is_some_and(|n| n.is_finite() && n > 0.0 && n <= 9007199254740991.0 && n.fract() == 0.0)
}
fn nonnegative(v: &Value) -> bool {
    v.as_f64().is_some_and(|n| n.is_finite() && n >= 0.0)
}
fn uuid(v: &Value) -> bool {
    v.as_str().is_some_and(|s| {
        let b = s.as_bytes();
        b.len() == 36
            && b.iter().enumerate().all(|(i, c)| {
                if [8, 13, 18, 23].contains(&i) {
                    *c == b'-'
                } else {
                    c.is_ascii_hexdigit()
                }
            })
            && (b'1'..=b'8').contains(&b[14])
            && b"89aAbB".contains(&b[19])
    })
}
fn timestamp(v: &Value) -> bool {
    let Some(s) = v.as_str() else { return false };
    let b = s.as_bytes();
    if b.len() < 20
        || b[4] != b'-'
        || b[7] != b'-'
        || b[10] != b'T'
        || b[13] != b':'
        || b[16] != b':'
        || *b.last().unwrap() != b'Z'
    {
        return false;
    }
    if !(0..19).all(|i| [4, 7, 10, 13, 16].contains(&i) || b[i].is_ascii_digit()) {
        return false;
    }
    if b.len() != 20
        && (b.len() < 22 || b[19] != b'.' || !b[20..b.len() - 1].iter().all(u8::is_ascii_digit))
    {
        return false;
    }
    let n = |r: std::ops::Range<usize>| s[r].parse::<u32>().unwrap_or(u32::MAX);
    let (m, d, h, min, sec) = (n(5..7), n(8..10), n(11..13), n(14..16), n(17..19));
    (1..=12).contains(&m)
        && (1..=31).contains(&d)
        && min <= 59
        && sec <= 59
        && (h < 24
            || (h == 24
                && min == 0
                && sec == 0
                && (b.len() == 20 || b[20..b.len() - 1].iter().all(|c| *c == b'0'))))
}
fn validate(e: &Value) -> Result<(), ()> {
    let c = &e["context"];
    let p = &e["payload"];
    if !keys(
        e,
        &[
            "schemaVersion",
            "event_id",
            "session_id",
            "sequence",
            "occurred_at",
            "context",
            "type",
            "payload",
        ],
    ) || e["schemaVersion"].as_f64() != Some(1.0)
        || !uuid(&e["event_id"])
        || !uuid(&e["session_id"])
        || !positive(&e["sequence"])
        || !timestamp(&e["occurred_at"])
        || !keys(c, &["work_id", "work_kind", "media_file_id", "episode_id"])
        || !positive(&c["work_id"])
        || !positive(&c["media_file_id"])
        || (!c["episode_id"].is_null() && !positive(&c["episode_id"]))
        || !c["work_kind"].as_str().is_some_and(|k| {
            [
                "movie",
                "series",
                "documentary",
                "anime",
                "variety",
                "homevideo",
                "other",
            ]
            .contains(&k)
        })
    {
        return Err(());
    }
    let ok = match e["type"].as_str().unwrap_or("") {
        "started" => keys(p, &["played_at"]) && positive(&p["played_at"]),
        "stateChanged" => {
            keys(p, &["state"])
                && p["state"].as_str().is_some_and(|s| {
                    [
                        "opening",
                        "playing",
                        "paused",
                        "buffering",
                        "seeking",
                        "ended",
                        "stopped",
                        "error",
                    ]
                    .contains(&s)
                })
        }
        "progress" => {
            keys(p, &["position_sec", "duration_sec"])
                && nonnegative(&p["position_sec"])
                && (p["duration_sec"].is_null() || nonnegative(&p["duration_sec"]))
        }
        "ended" => keys(p, &["reason"]) && p["reason"] == "eof",
        "stopped" => {
            keys(p, &["reason"])
                && p["reason"]
                    .as_str()
                    .is_some_and(|s| ["user", "replaced", "shutdown"].contains(&s))
        }
        "error" => {
            keys(p, &["code", "retryable"])
                && p["retryable"].is_boolean()
                && p["code"].as_str().is_some_and(|s| {
                    let b = s.as_bytes();
                    !b.is_empty()
                        && b.len() <= 64
                        && b[0].is_ascii_uppercase()
                        && b.iter()
                            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || *c == b'_')
                })
        }
        _ => false,
    };
    if ok { Ok(()) } else { Err(()) }
}
// JSON.stringify fixed/scientific thresholds, positive exponent sign, -0.
fn js_number(n: &serde_json::Number) -> String {
    let f = n.as_f64().unwrap();
    if f == 0.0 {
        return "0".into();
    }
    // Display gives the shortest significant-digit count, but chooses the
    // upper decimal on an exact tie (e.g. 137839762462415.625 -> ...63).
    // ECMAScript chooses the even decimal (...62). Precision formatting uses
    // round-to-even, so round the original binary value at that same count.
    let shortest = f.abs().to_string();
    let significant = shortest.split('e').next().unwrap().replace('.', "");
    let precision = significant.trim_matches('0').len();
    let raw = format!("{:.*e}", precision - 1, f);
    let (sign, raw) = if let Some(r) = raw.strip_prefix('-') {
        ("-", r)
    } else {
        ("", raw.as_str())
    };
    let (mantissa, exp) = if let Some((m, e)) = raw.split_once('e') {
        (m, e.parse::<i32>().unwrap())
    } else {
        (raw, 0)
    };
    let point = mantissa.find('.').unwrap_or(mantissa.len()) as i32;
    let mut digits = mantissa.replace('.', "");
    let leading = digits.bytes().take_while(|b| *b == b'0').count();
    digits.drain(..leading);
    let decimal = point + exp - leading as i32;
    while digits.len() > 1 && digits.ends_with('0') {
        digits.pop();
    }
    if decimal > 0 && decimal <= 21 {
        let d = decimal as usize;
        if digits.len() <= d {
            format!("{sign}{digits}{}", "0".repeat(d - digits.len()))
        } else {
            format!("{sign}{}.{}", &digits[..d], &digits[d..])
        }
    } else if decimal <= 0 && decimal > -6 {
        format!("{sign}0.{}{digits}", "0".repeat((-decimal) as usize))
    } else {
        let exponent = decimal - 1;
        let tail = if digits.len() > 1 {
            format!(".{}", &digits[1..])
        } else {
            String::new()
        };
        format!(
            "{sign}{}{tail}e{}{exponent}",
            &digits[..1],
            if exponent >= 0 { "+" } else { "" }
        )
    }
}
fn js_json(v: &Value) -> String {
    match v {
        Value::Number(n) => js_number(n),
        Value::Array(a) => format!("[{}]", a.iter().map(js_json).collect::<Vec<_>>().join(",")),
        _ => serde_json::to_string(v).unwrap(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonical_numbers_preserve_js_thresholds_and_even_halfway_rounding() {
        for (number, expected) in [
            (-0.0, "0"),
            (1e-7, "1e-7"),
            (1e-6, "0.000001"),
            (1e20, "100000000000000000000"),
            (1e21, "1e+21"),
            (137839762462415.625, "137839762462415.62"),
            (f64::MIN_POSITIVE, "2.2250738585072014e-308"),
            (f64::MAX, "1.7976931348623157e+308"),
        ] {
            assert_eq!(js_json(&json!(number)), expected);
        }
    }

    #[test]
    fn utc_validation_matches_calendar_overflow_and_midnight_rules() {
        for timestamp_text in [
            "2026-02-31T00:00:00Z",
            "0000-01-01T00:00:00Z",
            "2026-11-01T24:00:00.000Z",
        ] {
            assert!(timestamp(&json!(timestamp_text)), "{timestamp_text}");
        }
        for timestamp_text in [
            "2026-13-01T00:00:00Z",
            "2026-11-01T24:00:00.0001Z",
            "2026-11-01T23:59:60Z",
            "2026-11-01 00:00:00Z",
        ] {
            assert!(!timestamp(&json!(timestamp_text)), "{timestamp_text}");
        }
    }
}
