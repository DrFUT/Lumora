import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { openDb } from '../../repository/db.ts';
import { handle } from '../../service/ipc_host.ts';
import { LumoraHistoryPort } from '../integration/lumora-history-port.mjs';

function seed(db) {
  const now = Math.floor(Date.now() / 1000);
  const sourceId = Number(db.prepare('INSERT INTO source(kind,name,config,created_at,updated_at) VALUES(?,?,?,?,?)').run('local','P1 local',null,now,now).lastInsertRowid);
  const libraryId = Number(db.prepare('INSERT INTO library(source_id,name,root_path,created_at,updated_at) VALUES(?,?,?,?,?)').run(sourceId,'P1 local','C:/P1',now,now).lastInsertRowid);
  const workId = Number(db.prepare('INSERT INTO work(kind,title,created_at,updated_at) VALUES(?,?,?,?)').run('movie','P1 history fixture',now,now).lastInsertRowid);
  const mediaId = Number(db.prepare('INSERT INTO media_file(source_id,library_id,rel_path,file_name,work_id,is_primary,added_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(sourceId,libraryId,'fixture.mp4','fixture.mp4',workId,1,now,now).lastInsertRowid);
  return { workId, mediaId };
}

test('exact launch adapter persists original identity/time and delegates replay/conflict checks to SQLite', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-p1-history-'));
  const dbPath = join(dir, 'history.db');
  let db = openDb({ path: dbPath });
  const { workId, mediaId } = seed(db);
  const calls = [];
  const invoke = async (cmd, args) => {
    calls.push({ cmd, args });
    return handle({ cmd, args }, { dbPath });
  };
  const port = new LumoraHistoryPort(invoke);
  const exactEvent = {
    schemaVersion: 1, event_id: randomUUID(), session_id: randomUUID(),
    work_id: workId, work_kind: 'movie', media_file_id: mediaId, episode_id: null,
    played_at: 1700000123, time_source: 'player_launch',
  };
  try {
    const first = await port.recordStarted(exactEvent);
    const duplicate = await port.recordStarted(exactEvent);
    const restarted = await new LumoraHistoryPort(invoke).recordStarted(exactEvent);
    assert.deepEqual(calls, Array.from({ length: 3 }, () => ({ cmd: 'playback_update', args: { event: exactEvent } })));
    assert.equal(first.data.duplicate, false);
    assert.equal(duplicate.data.duplicate, true);
    assert.equal(restarted.data.duplicate, true);
    await assert.rejects(() => port.recordStarted({ ...exactEvent, played_at: exactEvent.played_at + 1 }), /event_id_conflict/);
    const legacy = await invoke('playback_update', { workId: `movie:${workId}`, episodeId: null, posSec: 0, durSec: null });
    assert.equal(legacy.ok, false);
    assert.equal(legacy.error.code, 'validation_failed');
    const before = calls.length;
    await assert.rejects(() => port.recordStarted({
      schemaVersion: 1, event_id: randomUUID(), session_id: randomUUID(), sequence: 1,
      occurred_at: new Date().toISOString(), type: 'started',
      context: { work_id: workId, work_kind: 'movie', media_file_id: mediaId, episode_id: null },
      payload: { played_at: exactEvent.played_at },
    }), /launch acknowledgement required/);
    assert.equal(calls.length, before, 'playing timestamps must not be relabeled as player_launch');
    db.close(); db = openDb({ path: dbPath });
    const state = db.prepare('SELECT media_file_id,work_id,position_sec FROM playback_state WHERE media_file_id=?').get(mediaId);
    const history = db.prepare('SELECT media_file_id,work_id,started_at FROM play_history WHERE media_file_id=?').all(mediaId);
    assert.deepEqual({ media_file_id: state.media_file_id, work_id: state.work_id }, { media_file_id: mediaId, work_id: workId });
    assert.equal(history.length, 1);
    assert.equal(history[0].started_at, exactEvent.played_at);
    assert.equal(db.prepare('SELECT play_count FROM playback_state WHERE media_file_id=?').get(mediaId).play_count, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM playback_event_receipt').get().count, 1);
    db.close(); db = openDb({ path: dbPath });
    const reopened = db.prepare('SELECT COUNT(*) AS count FROM play_history WHERE work_id=? AND media_file_id=?').get(workId, mediaId);
    assert.equal(reopened.count, 1);
  } finally { try { db.close(); } catch {} rmSync(dir, { recursive: true, force: true }); }
});
