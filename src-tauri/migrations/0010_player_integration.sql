-- Integration IPC v1. Main application owns history and progress.
CREATE TABLE lumora_player_session (
 session_id TEXT PRIMARY KEY, context_json TEXT NOT NULL, sequence INTEGER NOT NULL,
 active INTEGER NOT NULL DEFAULT 1, terminal INTEGER NOT NULL DEFAULT 0,
 started_at INTEGER, history_id INTEGER
);
CREATE UNIQUE INDEX lumora_player_one_active ON lumora_player_session(active) WHERE active=1;
CREATE TABLE lumora_player_event (
 event_id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES lumora_player_session(session_id),
 sequence INTEGER NOT NULL, canonical_json TEXT NOT NULL, received_at INTEGER NOT NULL,
 UNIQUE(session_id,sequence)
);
