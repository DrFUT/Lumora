import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { validateEvent } from '../../player-p0/contracts/protocol.mjs';
import {installProjection,projectStarted} from './exact-history-projection.mjs';

const canonicalEvent = (event) => JSON.stringify({
  schemaVersion: event.schemaVersion, event_id: event.event_id, session_id: event.session_id,
  sequence: event.sequence, occurred_at: event.occurred_at, context: event.context,
  type: event.type, payload: event.payload,
});

export class EventReceiptStore {
  #db;
  #exactHistory;
  constructor(path,{exactHistory=false}={}) {
    mkdirSync(dirname(path), { recursive: true });
    this.#db = new DatabaseSync(path);
    this.#db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
    this.#exactHistory=exactHistory;
    this.#db.exec(`CREATE TABLE IF NOT EXISTS p1_event_receipt (
      event_id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      canonical_sha256 TEXT NOT NULL,
      canonical_json TEXT NOT NULL,
      received_at TEXT NOT NULL,
      UNIQUE(session_id, sequence)
    );
    CREATE TABLE IF NOT EXISTS p1_watch_history (
      session_id TEXT PRIMARY KEY, work_id INTEGER NOT NULL,
      media_file_id INTEGER NOT NULL, played_at INTEGER NOT NULL
    );`);
    if(exactHistory)installProjection(this.#db);
  }

  accept(event) {
    validateEvent(event);
    const canonical = canonicalEvent(event);
    const hash = createHash('sha256').update(canonical).digest('hex');
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.#db.prepare('SELECT canonical_sha256 FROM p1_event_receipt WHERE event_id=?').get(event.event_id);
      if (existing) {
        if (existing.canonical_sha256 !== hash) throw new Error('event_id_conflict');
        this.#db.exec('COMMIT');
        return { status: 'duplicate', event_id: event.event_id };
      }
      const previousEvent = this.#db.prepare('SELECT canonical_json,event_type FROM p1_event_receipt WHERE session_id=? ORDER BY sequence DESC LIMIT 1').get(event.session_id);
      if (previousEvent) {
        const old = JSON.parse(previousEvent.canonical_json);
        if (Object.keys(old.context).some(key => old.context[key] !== event.context[key])) throw new Error('session_context_conflict');
        if (['ended','stopped','error'].includes(previousEvent.event_type)) throw new Error('event_after_terminal');
      }
      const started = this.#db.prepare('SELECT 1 FROM p1_watch_history WHERE session_id=?').get(event.session_id);
      if (event.type === 'progress' && !started) throw new Error('progress_before_started');
      const previous = this.#db.prepare('SELECT MAX(sequence) AS sequence FROM p1_event_receipt WHERE session_id=?').get(event.session_id);
      const max = previous?.sequence == null ? 0 : Number(previous.sequence);
      if (event.sequence !== max + 1) throw new Error(`sequence_gap:${max + 1}:${event.sequence}`);
      this.#db.prepare(`INSERT INTO p1_event_receipt(event_id,session_id,sequence,event_type,canonical_sha256,canonical_json,received_at)
        VALUES(?,?,?,?,?,?,?)`).run(event.event_id, event.session_id, event.sequence, event.type, hash, canonical, new Date().toISOString());
      if (event.type === 'started') {
        if(this.#exactHistory)projectStarted(this.#db,event);
        this.#db.prepare('INSERT INTO p1_watch_history(session_id,work_id,media_file_id,played_at) VALUES(?,?,?,?) ON CONFLICT(session_id) DO NOTHING')
          .run(event.session_id, event.context.work_id, event.context.media_file_id, event.payload.played_at);
      }
      this.#db.exec('COMMIT');
      return { status: 'accepted', event_id: event.event_id };
    } catch (error) {
      try { this.#db.exec('ROLLBACK'); } catch {}
      throw error;
    }
  }

  count(sessionId = null) {
    return Number((sessionId
      ? this.#db.prepare('SELECT COUNT(*) AS count FROM p1_event_receipt WHERE session_id=?').get(sessionId)
      : this.#db.prepare('SELECT COUNT(*) AS count FROM p1_event_receipt').get()).count);
  }

  close() { this.#db.close(); }

  history() { return this.#db.prepare('SELECT work_id,media_file_id,played_at FROM p1_watch_history ORDER BY rowid').all(); }
}
