import { createHash } from 'node:crypto';
import type { Db } from './db.ts';
import { now, tx } from './db.ts';
import { upsertState, appendHistory, bumpPlayCount } from './playback.ts';

/** One immutable event per successful external-player process launch.
 * This is not a first-frame/decoder acknowledgement from PotPlayer.
 */
export interface StartedEvent {
  schemaVersion: 1;
  event_id: string;
  session_id: string;
  work_id: number;
  work_kind: string;
  media_file_id: number;
  episode_id: number | null;
  played_at: number;
  time_source: 'player_launch';
}

export class PlaybackEventError extends Error {
  code: 'validation_failed' | 'conflict';
  constructor(code: 'validation_failed' | 'conflict', message: string) {
    super(message); this.code = code;
  }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const positive = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const keys = ['schemaVersion','event_id','session_id','work_id','work_kind','media_file_id','episode_id','played_at','time_source'];

export function parseStartedEvent(raw: unknown): StartedEvent {
  const e = raw as StartedEvent | null;
  if (!e || typeof e !== 'object' || Array.isArray(e) ||
      Object.keys(e).length !== keys.length || keys.some(k => !Object.hasOwn(e, k)) ||
      e.schemaVersion !== 1 || e.time_source !== 'player_launch' ||
      typeof e.event_id !== 'string' || !uuid.test(e.event_id) ||
      typeof e.session_id !== 'string' || !uuid.test(e.session_id) ||
      !positive(e.work_id) || !positive(e.media_file_id) || !positive(e.played_at) ||
      (e.episode_id !== null && !positive(e.episode_id)) ||
      !['movie','series','documentary','anime','variety','homevideo','other'].includes(e.work_kind)) {
    throw new PlaybackEventError('validation_failed', 'invalid_started_event');
  }
  // Fixed order, no caller object ordering or extra fields in the content hash.
  return {schemaVersion:1,event_id:e.event_id.toLowerCase(),session_id:e.session_id.toLowerCase(),
    work_id:e.work_id,work_kind:e.work_kind,media_file_id:e.media_file_id,
    episode_id:e.episode_id,played_at:e.played_at,time_source:e.time_source};
}

/** Validate all three identities, including the episode's own work ownership. */
export function assertPlaybackIdentity(db: Db, workId: number, mediaFileId: number,
  episodeId: number | null, workKind?: string): void {
  const row = db.prepare(`SELECT m.work_id,m.episode_id,w.kind,w.deleted_at,
    e.work_id AS episode_work_id FROM media_file m JOIN work w ON w.id=m.work_id
    LEFT JOIN episode e ON e.id=m.episode_id WHERE m.id=?`).get(mediaFileId);
  if (!row || row.deleted_at !== null || row.work_id !== workId ||
      (row.episode_id ?? null) !== episodeId ||
      (workKind !== undefined && row.kind !== workKind) ||
      (episodeId !== null && row.episode_work_id !== workId)) {
    throw new PlaybackEventError('conflict', 'playback_identity_conflict');
  }
}

/** Receipt, progress, history and count share one SQLite write transaction.
 * UNIQUE keys are the final database guard; BEGIN IMMEDIATE serializes the
 * content comparison and writes across independent IPC processes.
 */
export function recordStartedEvent(db: Db, raw: unknown) {
  const event = parseStartedEvent(raw);
  const canonical = JSON.stringify(event);
  const hash = createHash('sha256').update(canonical).digest('hex');
  return tx(db, () => {
    const prior = db.prepare('SELECT canonical_sha256,history_id FROM playback_event_receipt WHERE event_id=?').get(event.event_id);
    if (prior) {
      if (prior.canonical_sha256 !== hash) throw new PlaybackEventError('conflict', 'event_id_conflict');
      return {ok:true,status:'duplicate',event_id:event.event_id,history_id:Number(prior.history_id)};
    }
    if (db.prepare('SELECT 1 FROM playback_event_receipt WHERE session_id=?').get(event.session_id)) {
      throw new PlaybackEventError('conflict', 'session_id_conflict');
    }
    assertPlaybackIdentity(db,event.work_id,event.media_file_id,event.episode_id,event.work_kind);
    const state = db.prepare('SELECT work_id,episode_id,last_played_at FROM playback_state WHERE media_file_id=?').get(event.media_file_id);
    if (state && (state.work_id !== event.work_id || (state.episode_id ?? null) !== event.episode_id)) {
      throw new PlaybackEventError('conflict', 'playback_state_identity_conflict');
    }
    // An old event delivered late still counts, but does not rewind newer progress.
    if (!state || Number(state.last_played_at ?? 0) <= event.played_at) {
      upsertState(db,{media_file_id:event.media_file_id,work_id:event.work_id,
        episode_id:event.episode_id,position_sec:1,completed:false,
        last_played_at:event.played_at});
    }
    const historyId = appendHistory(db,{media_file_id:event.media_file_id,work_id:event.work_id,
      episode_id:event.episode_id,started_at:event.played_at,position_from:1});
    if (!bumpPlayCount(db,event.media_file_id)) throw new Error('playback_count_write_failed');
    db.prepare(`INSERT INTO playback_event_receipt
      (event_id,session_id,canonical_sha256,canonical_json,history_id,received_at) VALUES(?,?,?,?,?,?)`)
      .run(event.event_id,event.session_id,hash,canonical,historyId,now());
    return {ok:true,status:'accepted',event_id:event.event_id,history_id:historyId};
  });
}
