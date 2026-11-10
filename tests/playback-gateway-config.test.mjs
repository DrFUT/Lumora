import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { openDb } from '../repository/db.ts';
import { resolveForPlayback } from '../service/ipc_host.ts';

for (const state of ['missing', 'corrupt-DPAPI']) test(`playback rejects ${state} saved credentials before producing an anonymous WebDAV URL`, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-playback-unreadable-'));
  const previousStore = process.env.LUMORA_SECRET_STORE_DIR;
  process.env.LUMORA_SECRET_STORE_DIR = dir;
  const ref = 'fixture:unreadable-playback-credential';
  if (state === 'corrupt-DPAPI') writeFileSync(join(dir, createHash('sha256').update(ref).digest('hex') + '.json'),
    JSON.stringify({ username: 'fixture-user', encrypted: 'not-a-valid-DPAPI-envelope' }));
  try {
  const db = openDb();
  const now = Math.floor(Date.now() / 1000);
  const sourceId = Number(db.prepare(
    'INSERT INTO source(kind,name,config,secret_ref,created_at,updated_at) VALUES(?,?,?,?,?,?)',
  ).run('webdav', 'unreadable-credential', JSON.stringify({ baseUrl: 'http://127.0.0.1:5244/dav' }),
    ref, now, now).lastInsertRowid);
  const libraryId = Number(db.prepare(
    'INSERT INTO library(source_id,name,root_path,created_at,updated_at) VALUES(?,?,?,?,?)',
  ).run(sourceId, 'remote', '/', now, now).lastInsertRowid);
  const workId = Number(db.prepare(
    'INSERT INTO work(kind,title,created_at,updated_at) VALUES(?,?,?,?)',
  ).run('movie', 'Remote Movie', now, now).lastInsertRowid);
  db.prepare(
    'INSERT INTO media_file(source_id,library_id,rel_path,file_name,work_id,is_primary,added_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
  ).run(sourceId, libraryId, '中文/Movie.mkv', 'Movie.mkv', workId, 1, now, now);

  const result = await resolveForPlayback({ cmd: 'play_resolve', args: { workId: `movie:${workId}` } }, { db });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'source_unreachable');
  assert.match(result.error.message, /无法读取.*凭据.*重新保存/);
  assert.equal(result.data, undefined, 'Rust must not receive a URL or launch a gateway/player');
  assert.equal(JSON.stringify(result).includes(ref), false);
  } finally {
    if (previousStore === undefined) delete process.env.LUMORA_SECRET_STORE_DIR;
    else process.env.LUMORA_SECRET_STORE_DIR = previousStore;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('internal play_resolve hands WebDAV credentials to Rust separately from its URL', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-playback-gateway-'));
  const credentialFile = join(dir, 'credentials.json');
  const previousCredentialFile = process.env.LUMORA_SECRET_FILE;
  const previousAllowEnv = process.env.LUMORA_SECRET_ALLOW_ENV;
  const password = 'test-only-secret';
  writeFileSync(credentialFile, JSON.stringify({
    'gateway-test': { username: 'test-user', password },
  }));
  process.env.LUMORA_SECRET_FILE = credentialFile;
  delete process.env.LUMORA_SECRET_ALLOW_ENV;

  const db = openDb();
  const now = Math.floor(Date.now() / 1000);
  const sourceId = Number(db.prepare(
    'INSERT INTO source(kind,name,config,secret_ref,created_at,updated_at) VALUES(?,?,?,?,?,?)',
  ).run('webdav', 'gateway-test', JSON.stringify({ baseUrl: 'http://127.0.0.1:5244/dav' }), 'gateway-test', now, now).lastInsertRowid);
  const libraryId = Number(db.prepare(
    'INSERT INTO library(source_id,name,root_path,created_at,updated_at) VALUES(?,?,?,?,?)',
  ).run(sourceId, 'gateway-test', '/movies', now, now).lastInsertRowid);
  const workId = Number(db.prepare(
    'INSERT INTO work(kind,title,created_at,updated_at) VALUES(?,?,?,?)',
  ).run('movie', 'Gateway Test', now, now).lastInsertRowid);
  db.prepare(
    'INSERT INTO media_file(source_id,library_id,rel_path,file_name,work_id,is_primary,added_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
  ).run(sourceId, libraryId, '电影/Test File.mp4', 'Test File.mp4', workId, 1, now, now);

  try {
    const result = await resolveForPlayback({ cmd: 'play_resolve', args: { workId: `movie:${workId}` } }, { db });
    assert.equal(result.ok, true);
    const data = result.data;
    const mediaUrl = new URL(data.location.uri);
    assert.equal(data.location.type, 'webdav');
    assert.equal(mediaUrl.username, '');
    assert.equal(mediaUrl.password, '');
    assert.equal(decodeURIComponent(mediaUrl.pathname), '/dav/movies/电影/Test File.mp4');
    assert.deepEqual(data.gateway.auth, { username: 'test-user', password });
    assert.equal(data.gateway.url, data.location.uri);
  } finally {
    try { db.close(); } catch { /* resolveForPlayback also closes its handle */ }
    if (previousCredentialFile === undefined) delete process.env.LUMORA_SECRET_FILE;
    else process.env.LUMORA_SECRET_FILE = previousCredentialFile;
    if (previousAllowEnv === undefined) delete process.env.LUMORA_SECRET_ALLOW_ENV;
    else process.env.LUMORA_SECRET_ALLOW_ENV = previousAllowEnv;
    rmSync(dir, { recursive: true, force: true });
  }
});
