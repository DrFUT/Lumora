use super::model::{Conversation, Message, Snapshot};
use rusqlite::{params, Connection, Result};
use std::path::Path;
const VERSION: i64 = 2;
fn has_column(c: &Connection, table: &str, column: &str) -> Result<bool> {
    let mut st = c.prepare(&format!("PRAGMA table_info({table})"))?;
    Ok(st
        .query_map([], |r| r.get::<_, String>(1))?
        .collect::<Result<Vec<_>>>()?
        .iter()
        .any(|x| x == column))
}
pub fn open(path: &Path) -> Result<Connection> {
    let mut c = Connection::open(path)?;
    c.execute_batch("PRAGMA foreign_keys=ON;")?;
    let v: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if v > VERSION {
        return Err(rusqlite::Error::InvalidQuery);
    }
    let tx = c.transaction()?;
    tx.execute_batch("CREATE TABLE IF NOT EXISTS jarvis_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE IF NOT EXISTS conversation(id TEXT PRIMARY KEY,title TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,model_id TEXT NOT NULL,status TEXT NOT NULL);CREATE TABLE IF NOT EXISTS message(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,role TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL,status TEXT NOT NULL,error_code TEXT);CREATE TABLE IF NOT EXISTS companion_state(id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL);")?;
    if !has_column(&tx, "message", "seq")? {
        tx.execute(
            "ALTER TABLE message ADD COLUMN seq INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
    }
    tx.execute(&format!("PRAGMA user_version={VERSION}"), [])?;
    tx.execute("INSERT INTO jarvis_meta(key,value) VALUES('schema_version',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",params![VERSION.to_string()])?;
    tx.commit()?;
    Ok(c)
}
fn meta(tx: &rusqlite::Transaction<'_>, k: &str, v: &str) -> Result<()> {
    tx.execute("INSERT INTO jarvis_meta(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",params![k,v])?;
    Ok(())
}
pub fn save_snapshot(c: &mut Connection, s: &Snapshot) -> Result<()> {
    let tx = c.transaction()?;
    tx.execute(
        "DELETE FROM conversation WHERE id NOT IN (SELECT value FROM json_each(?1))",
        params![serde_json::to_string(
            &s.conversations
                .iter()
                .map(|v| v.id.clone())
                .collect::<Vec<_>>()
        )
        .unwrap_or("[]".into())],
    )?;
    for v in &s.conversations {
        tx.execute("INSERT INTO conversation(id,title,created_at,updated_at,model_id,status) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(id) DO UPDATE SET title=excluded.title,updated_at=excluded.updated_at,model_id=excluded.model_id,status=excluded.status",params![v.id,v.title,v.created_at,v.updated_at,v.model_id,v.status])?;
        tx.execute(
            "DELETE FROM message WHERE conversation_id=?1",
            params![v.id],
        )?;
        for (seq, m) in v.messages.iter().enumerate() {
            tx.execute("INSERT INTO message(id,conversation_id,role,content,created_at,status,error_code,seq) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",params![m.id,m.conversation_id,m.role,m.content,m.timestamp,m.status,m.error_code,seq as i64])?;
        }
    }
    tx.execute("INSERT INTO companion_state(id,payload) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",params![serde_json::to_string(&s.companion).unwrap_or_default()])?;
    meta(&tx, "active_conversation_id", &s.active_conversation_id)?;
    meta(
        &tx,
        "settings",
        &serde_json::to_string(&s.settings).unwrap_or_default(),
    )?;
    meta(
        &tx,
        "provider",
        &serde_json::to_string(&s.provider).unwrap_or_default(),
    )?;
    meta(&tx,"tasks",&serde_json::to_string(&s.tasks).unwrap_or_default())?;
    tx.commit()
}
pub fn load(default: &Snapshot, c: &Connection) -> Result<Snapshot> {
    let mut out = default.clone();
    let mut st=c.prepare("SELECT id,title,created_at,updated_at,model_id,status FROM conversation ORDER BY updated_at DESC,id DESC")?;
    out.conversations = st
        .query_map([], |r| {
            Ok(Conversation {
                id: r.get(0)?,
                title: r.get(1)?,
                created_at: r.get(2)?,
                updated_at: r.get(3)?,
                model_id: r.get(4)?,
                status: r.get(5)?,
                messages: Vec::new(),
            })
        })?
        .collect::<Result<Vec<_>>>()?;
    for v in &mut out.conversations {
        let mut ms=c.prepare("SELECT id,conversation_id,role,content,created_at,status,error_code FROM message WHERE conversation_id=?1 ORDER BY seq,created_at,id")?;
        v.messages = ms
            .query_map([&v.id], |r| {
                Ok(Message {
                    id: r.get(0)?,
                    conversation_id: r.get(1)?,
                    role: r.get(2)?,
                    content: r.get(3)?,
                    timestamp: r.get(4)?,
                    status: r.get(5)?,
                    error_code: r.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>>>()?;
        for m in &mut v.messages {
            if matches!(m.status.as_str(), "pending" | "streaming") {
                m.status = "failed".into();
                m.error_code = Some("interrupted".into());
            }
        }
        if matches!(v.status.as_str(), "pending" | "streaming") {
            v.status = "interrupted".into();
        }
    }
    if let Ok(x) = c.query_row(
        "SELECT value FROM jarvis_meta WHERE key='active_conversation_id'",
        [],
        |r| r.get::<_, String>(0),
    ) {
        out.active_conversation_id = x;
    }
    if let Ok(x) = c.query_row(
        "SELECT value FROM jarvis_meta WHERE key='settings'",
        [],
        |r| r.get::<_, String>(0),
    ) {
        if let Ok(v) = serde_json::from_str(&x) {
            out.settings = v;
        }
    }
    if let Ok(x) = c.query_row(
        "SELECT value FROM jarvis_meta WHERE key='provider'",
        [],
        |r| r.get::<_, String>(0),
    ) {
        if let Ok(v) = serde_json::from_str(&x) {
            out.provider = v;
        }
    }
    if let Ok(x) = c.query_row("SELECT payload FROM companion_state WHERE id=1", [], |r| {
        r.get::<_, String>(0)
    }) {
        if let Ok(v) = serde_json::from_str(&x) {
            out.companion = v;
        }
    }
    if let Ok(x)=c.query_row("SELECT value FROM jarvis_meta WHERE key='tasks'",[],|r|r.get::<_,String>(0)){
        if let Ok(tasks)=serde_json::from_str::<Vec<super::capabilities::Task>>(&x){out.tasks=tasks;for task in &mut out.tasks{task.recover();}}
    }
    if out.active_conversation_id.is_empty() {
        out.active_conversation_id = out
            .conversations
            .first()
            .map(|v| v.id.clone())
            .unwrap_or_default();
    }
    Ok(out)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn transaction_order_recovery_and_cascade() {
        let p = std::env::temp_dir().join(format!("jarvis-store-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&p);
        let mut c = open(&p).unwrap();
        let mut s = Snapshot::default();
        s.conversations.push(Conversation {
            id: "c".into(),
            title: "T".into(),
            created_at: "1".into(),
            updated_at: "2".into(),
            model_id: "m".into(),
            status: "active".into(),
            messages: vec![
                Message {
                    id: "1".into(),
                    conversation_id: "c".into(),
                    role: "user".into(),
                    content: "x".into(),
                    timestamp: "1".into(),
                    status: "pending".into(),
                    error_code: None,
                },
                Message {
                    id: "2".into(),
                    conversation_id: "c".into(),
                    role: "assistant".into(),
                    content: "y".into(),
                    timestamp: "2".into(),
                    status: "completed".into(),
                    error_code: None,
                },
            ],
        });
        save_snapshot(&mut c, &s).unwrap();
        let r = load(&Snapshot::default(), &c).unwrap();
        assert_eq!(
            r.conversations[0].messages[0].error_code.as_deref(),
            Some("interrupted")
        );
        s.conversations.clear();
        save_snapshot(&mut c, &s).unwrap();
        assert_eq!(
            c.query_row("SELECT count(*) FROM message", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            0
        );
        drop(c);
        let _ = std::fs::remove_file(p);
    }
}

#[cfg(test)]
mod migration_tests {
    use super::*;
    fn path(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!(
            "jarvis-{name}-{}.db",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ))
    }
    #[test]
    fn migrates_v1_without_losing_messages() {
        let p = path("v1");
        let c = Connection::open(&p).unwrap();
        c.execute_batch("PRAGMA user_version=1;CREATE TABLE conversation(id TEXT PRIMARY KEY,title TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,model_id TEXT NOT NULL,status TEXT NOT NULL);CREATE TABLE message(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,role TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL,status TEXT NOT NULL,error_code TEXT);INSERT INTO conversation VALUES('c','old','1','2','m','active');INSERT INTO message VALUES('m','c','user','kept','1','completed',NULL);").unwrap();
        drop(c);
        let c = open(&p).unwrap();
        assert!(has_column(&c, "message", "seq").unwrap());
        assert_eq!(
            load(&Snapshot::default(), &c).unwrap().conversations[0].messages[0].content,
            "kept"
        );
        assert_eq!(
            c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            VERSION
        );
    }
    #[test]
    fn refuses_future_version_without_changing_it() {
        let p = path("future");
        let c = Connection::open(&p).unwrap();
        c.execute_batch("PRAGMA user_version=99;").unwrap();
        drop(c);
        assert!(open(&p).is_err());
        let c = Connection::open(p).unwrap();
        assert_eq!(
            c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            99
        );
    }
    #[test]
    fn migration_failure_rolls_back_schema() {
        let p = path("rollback");
        let c = Connection::open(&p).unwrap();
        c.execute_batch("PRAGMA user_version=1;CREATE VIEW message AS SELECT 1 AS id;")
            .unwrap();
        drop(c);
        assert!(open(&p).is_err());
        let c = Connection::open(p).unwrap();
        assert_eq!(
            c.query_row(
                "SELECT count(*) FROM sqlite_master WHERE name='conversation'",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            0
        );
        assert_eq!(
            c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
}
