-- Additive upgrade: no old history is rewritten, deduplicated or backfilled.
-- Receipts intentionally survive catalog/history deletion: deleting a history
-- entry must not make an already committed event count as a new playback.
-- history_id is an audit reference, not a cascading foreign key.
CREATE TABLE playback_event_receipt (
  event_id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL UNIQUE,
  canonical_sha256 TEXT NOT NULL,
  canonical_json TEXT NOT NULL,
  history_id INTEGER NOT NULL,
  received_at INTEGER NOT NULL
);
