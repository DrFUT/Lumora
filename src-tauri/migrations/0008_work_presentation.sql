-- Rebuildable provider presentation cache, independent of confirmed metadata.
CREATE TABLE work_presentation (
  work_id INTEGER PRIMARY KEY REFERENCES work(id) ON DELETE CASCADE,
  tmdb_id INTEGER NOT NULL,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
