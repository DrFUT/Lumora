import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createServer as netServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createApp } from '../app.mjs';
import { createServer } from 'node:http';
import { loadConfig } from '../config.mjs';
import { createDohResolver } from '../doh.mjs';
import { openDatabase } from '../db.mjs';
import { SmtpEmailAdapter } from '../email.mjs';
import { createLogger } from '../logger.mjs';
import { pruneDatabase, watermarkOf } from '../retention.mjs';
import { createSync } from '../sync.mjs';
import { backupDatabase } from '../backup.mjs';
import { restoreDrill } from '../restore-drill.mjs';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** 测试默认静音，避免用例输出被访问日志淹没；需要断言日志时显式传 log。 */
const silent = { error() {}, warn() {}, log() {} };

async function harness(options = {}) {
  const app = createApp({ log: createLogger('error', silent), environment: 'test', dbPath: ':memory:', ...options });
  const server = createServer(app.handler); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, init = {}) => { const res = await fetch(base + path, { ...init, headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers || {}) } }); const type = res.headers.get('content-type') || ''; return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) }; };
  return { app, call, close: () => new Promise((resolve) => server.close(() => { app.db.close(); resolve(); })) };
}
async function account(h, email = 'alice@example.test') {
  await h.call('/v1/auth/register', { method: 'POST', body: JSON.stringify({ email, password: 'correct horse battery staple' }) });
  const message = h.app.emailAdapter.latest('verify'); assert.ok(message?.token);
  assert.equal((await h.call('/v1/auth/email/verify', { method: 'POST', body: JSON.stringify({ token: message.token }) })).body.verified, true);
  return (await h.call('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password: 'correct horse battery staple' }) })).body.access_token;
}

test('health and invalid configuration boundaries', async () => {
  assert.throws(() => loadConfig({ environment: 'invalid' }), /CLOUD_ENV/); assert.throws(() => loadConfig({ environment: 'production', dbPath: 'cloud-development.sqlite' }), /production database path/); assert.throws(() => loadConfig({ environment: 'test', logLevel: 'verbose' }), /CLOUD_LOG_LEVEL/); assert.equal(loadConfig({ environment: 'test' }).logLevel, 'info'); assert.equal(loadConfig({ environment: 'test', logLevel: 'debug' }).logLevel, 'debug'); const h = await harness(); try { const health = await h.call('/healthz'); assert.equal(health.status, 200); assert.equal(health.body.status, 'ok'); assert.equal((await h.call('/v1/sync')).status, 401); } finally { await h.close(); }
});

test('registration is generic, verification is one-time, and login is authorized', async () => {
  const h = await harness(); try { const first = await h.call('/v1/auth/register', { method: 'POST', body: JSON.stringify({ email: 'Alice@Example.Test', password: 'correct horse battery staple' }) }); const duplicate = await h.call('/v1/auth/register', { method: 'POST', body: JSON.stringify({ email: 'alice@example.test', password: 'correct horse battery staple' }) }); assert.equal(first.status, 202); assert.deepEqual(first.body.accepted, duplicate.body.accepted); const token = h.app.emailAdapter.latest('verify').token; assert.equal((await h.call('/v1/auth/email/verify', { method: 'POST', body: JSON.stringify({ token }) })).body.verified, true); assert.equal((await h.call('/v1/auth/email/verify', { method: 'POST', body: JSON.stringify({ token }) })).body.verified, false); assert.equal((await h.call('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email: 'alice@example.test', password: 'wrong wrong wrong' }) })).status, 401); assert.ok((await h.call('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email: 'alice@example.test', password: 'correct horse battery staple' }) })).body.access_token); } finally { await h.close(); }
});

test('password reset is generic, one-time and revokes sessions', async () => {
  const h = await harness(); try { const access = await account(h, 'reset@example.test'); assert.equal((await h.call('/v1/auth/password/reset/request', { method: 'POST', body: JSON.stringify({ email: 'reset@example.test' }) })).status, 202); const message = h.app.emailAdapter.latest('reset'); assert.ok(message?.token); assert.equal((await h.call('/v1/auth/password/reset/confirm', { method: 'POST', body: JSON.stringify({ token: message.token, new_password: 'a different secure password' }) })).body.completed, true); assert.equal((await h.call('/v1/auth/password/reset/confirm', { method: 'POST', body: JSON.stringify({ token: message.token, new_password: 'another secure password' }) })).body.completed, false); assert.equal((await h.call('/v1/sync', { headers: { authorization: `Bearer ${access}` } })).status, 401); } finally { await h.close(); }
});

test('logout revokes its bearer session for protected HTTP routes', async () => {
  const h = await harness();
  try {
    const access = await account(h, 'logout@example.test');
    const auth = { authorization: `Bearer ${access}` };
    assert.equal((await h.call('/v1/sync', { headers: auth })).status, 200);
    assert.equal((await h.call('/v1/auth/logout', { method: 'POST', headers: auth })).status, 200);
    assert.equal((await h.call('/v1/sync', { headers: auth })).status, 401);
  } finally { await h.close(); }
});

test('an expired session is rejected using a controllable clock', async () => {
  let at = 1_800_000_000_000;
  const h = await harness({ sessionTtlSec: 300, clock: () => at });
  try {
    const access = await account(h, 'expired@example.test');
    assert.equal((await h.call('/v1/sync', { headers: { authorization: `Bearer ${access}` } })).status, 200);
    at += 300_000;
    assert.equal((await h.call('/v1/sync', { headers: { authorization: `Bearer ${access}` } })).status, 401);
  } finally { await h.close(); }
});

test('password reset rejects the old session and permits login with the new password', async () => {
  const h = await harness();
  try {
    const oldAccess = await account(h, 'reset-login@example.test');
    assert.equal((await h.call('/v1/auth/password/reset/request', { method: 'POST', body: JSON.stringify({ email: 'reset-login@example.test' }) })).status, 202);
    const message = h.app.emailAdapter.latest('reset');
    assert.ok(message?.token);
    assert.equal((await h.call('/v1/auth/password/reset/confirm', { method: 'POST', body: JSON.stringify({ token: message.token, new_password: 'new secure password 123' }) })).body.completed, true);
    assert.equal((await h.call('/v1/sync', { headers: { authorization: `Bearer ${oldAccess}` } })).status, 401);
    assert.equal((await h.call('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email: 'reset-login@example.test', password: 'new secure password 123' }) })).status, 200);
  } finally { await h.close(); }
});

test('the auth HTTP rate limiter rejects the thirteenth request in one minute per route', async () => {
  const h = await harness();
  try {
    for (let i = 0; i < 12; i += 1) {
      assert.equal((await h.call('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email: 'missing@example.test', password: 'not a valid account password' }) })).status, 401);
    }
    const limited = await h.call('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email: 'missing@example.test', password: 'not a valid account password' }) });
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error, 'rate_limited');
  } finally { await h.close(); }
});

test('local mailbox serves associated verification and reset messages only when enabled', async () => {
  const h = await harness({ environment: 'development', localMailboxEnabled: true });
  try {
    assert.equal((await h.call('/__dev/mailbox')).status, 200);
    assert.equal((await h.call('/v1/auth/register', { method: 'POST', body: JSON.stringify({ email: 'mailbox@example.test', password: 'correct horse battery staple' }) })).status, 202);
    let messages = (await h.call('/__dev/mailbox')).body.messages;
    assert.equal(messages.length, 1);
    assert.equal(messages[0].purpose, 'verify');
    assert.equal(messages[0].to, 'mailbox@example.test');
    const verifyToken = /校验码：([^\n]+)/.exec(messages[0].text)?.[1];
    assert.ok(verifyToken);
    assert.equal((await h.call('/v1/auth/email/verify', { method: 'POST', body: JSON.stringify({ token: verifyToken }) })).body.verified, true);
    assert.equal((await h.call('/v1/auth/password/reset/request', { method: 'POST', body: JSON.stringify({ email: 'mailbox@example.test' }) })).status, 202);
    messages = (await h.call('/__dev/mailbox')).body.messages;
    assert.equal(messages.length, 2);
    assert.equal(messages[1].purpose, 'reset');
    assert.equal(messages[1].to, 'mailbox@example.test');
    const resetToken = /校验码：([^\n]+)/.exec(messages[1].text)?.[1];
    assert.ok(resetToken);
    assert.equal((await h.call('/v1/auth/password/reset/confirm', { method: 'POST', body: JSON.stringify({ token: resetToken, new_password: 'mailbox reset password 123' }) })).body.completed, true);
    assert.deepEqual((await h.call('/__dev/mailbox', { method: 'DELETE' })).body.cleared, 2);
    assert.equal((await h.call('/__dev/mailbox')).body.messages.length, 0);
  } finally { await h.close(); }
});

test('local mailbox is opt-in, development-only, and requires loopback binding', async () => {
  assert.throws(() => loadConfig({ environment: 'production', localMailboxEnabled: true }), /available only in development/);
  assert.throws(() => loadConfig({ environment: 'test', localMailboxEnabled: true }), /available only in development/);
  assert.throws(() => loadConfig({ environment: 'development', localMailboxEnabled: true, host: '0.0.0.0' }), /requires CLOUD_HOST=127.0.0.1/);
  const h = await harness();
  try { assert.equal((await h.call('/__dev/mailbox')).status, 404); }
  finally { await h.close(); }
});

test('configured SMTP adapter resolves the registered recipient without sending mail', async () => {
  const saved = { ...process.env };
  const dir = mkdtempSync(join(tmpdir(), 'lumora-smtp-recipient-'));
  try {
    process.env.CLOUD_TLS_TERMINATED = 'true';
    process.env.CLOUD_CURSOR_SECRET = 'test-cursor-secret-'.padEnd(40, 'x');
    process.env.CLOUD_SMTP_HOST = 'smtp.invalid';
    process.env.CLOUD_SMTP_FROM = 'noreply@example.test';
    process.env.CLOUD_HOST = '127.0.0.1';
    delete process.env.CLOUD_LOCAL_MAILBOX;
    const app = createApp({ environment: 'production', dbPath: join(dir, 'smtp.sqlite') });
    try {
      app.db.prepare('INSERT INTO users (id,email_normalized,password_hash,created_at) VALUES (?,?,?,?)').run('smtp-user', 'smtp-recipient@example.test', 'unused', Date.now());
      assert.equal(await app.emailAdapter.resolveRecipient('smtp-user'), 'smtp-recipient@example.test');
      assert.equal(await app.emailAdapter.resolveRecipient('missing-user'), null);
    } finally { app.db.close(); }
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('watch history is isolated, idempotent, revision protected, paginated and tombstoned', async () => {
  const h = await harness(); try { const alice = await account(h); const bob = await account(h, 'bob@example.test'); const body = { work_ref: 'tmdb:movie:157336', event_type: 'progress', position_sec: 12, occurred_at: Date.now(), device_id: 'test-device' }; const headers = { authorization: `Bearer ${alice}`, 'idempotency-key': 'watch-create-001' }; const created = await h.call('/v1/sync/watch-events/event_1234', { method: 'PUT', headers, body: JSON.stringify(body) }); assert.equal(created.status, 201); assert.equal((await h.call('/v1/sync/watch-events/event_1234', { method: 'PUT', headers, body: JSON.stringify(body) })).body.revision, 1); assert.equal((await h.call('/v1/sync/watch-events/event_1234', { method: 'PUT', headers: { ...headers, 'idempotency-key': 'watch-create-002' }, body: JSON.stringify({ ...body, position_sec: 13 }) })).status, 409); const update = await h.call('/v1/sync/watch-events/event_1234', { method: 'PUT', headers: { authorization: `Bearer ${alice}`, 'idempotency-key': 'watch-update-001', 'if-match': '1' }, body: JSON.stringify({ ...body, position_sec: 30, base_revision: 1 }) }); assert.equal(update.body.revision, 2); assert.equal((await h.call('/v1/sync', { headers: { authorization: `Bearer ${bob}` } })).body.items.length, 0); const page = await h.call('/v1/sync?limit=1', { headers: { authorization: `Bearer ${alice}` } }); assert.equal(page.body.items.length, 1); const deleteHeaders = { authorization: `Bearer ${alice}`, 'if-match': '2', 'idempotency-key': 'watch-delete-001' }; const deleted = await h.call('/v1/sync/watch-events/event_1234', { method: 'DELETE', headers: deleteHeaders }); assert.equal(deleted.body.revision, 3); assert.ok(deleted.body.deleted_at); assert.equal((await h.call('/v1/sync/watch-events/event_1234', { method: 'DELETE', headers: deleteHeaders })).body.revision, 3); } finally { await h.close(); }
});

test('sync cursors are tamper resistant and idempotency binds the entity and revision precondition', async () => {
  const h = await harness(); try {
    const alice = await account(h); const body = { work_ref: 'tmdb:movie:1', event_type: 'started', occurred_at: Date.now() };
    const headers = { authorization: `Bearer ${alice}`, 'idempotency-key': 'same-key-001' };
    assert.equal((await h.call('/v1/sync/watch-events/event_first1', { method: 'PUT', headers, body: JSON.stringify(body) })).status, 201);
    assert.equal((await h.call('/v1/sync/watch-events/event_other1', { method: 'PUT', headers, body: JSON.stringify(body) })).status, 409);
    const page = await h.call('/v1/sync?limit=1', { headers: { authorization: `Bearer ${alice}` } });
    assert.equal((await h.call('/v1/sync', { headers: { authorization: `Bearer ${alice}`, 'accept-version': '2' } })).body.error, 'unsupported_version');
    const cursor = page.body.next_cursor; assert.ok(cursor);
    const [payload, signature] = cursor.split('.'); const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString()); parsed.s += 100;
    const tampered = `${Buffer.from(JSON.stringify(parsed)).toString('base64url')}.${signature}`;
    assert.equal((await h.call(`/v1/sync?cursor=${encodeURIComponent(tampered)}`, { headers: { authorization: `Bearer ${alice}` } })).body.error, 'cursor_expired');
    const bob = await account(h, 'cursor-bob@example.test');
    assert.equal((await h.call(`/v1/sync?cursor=${encodeURIComponent(cursor)}`, { headers: { authorization: `Bearer ${bob}` } })).body.error, 'cursor_expired');
  } finally { await h.close(); }
});

test('TMDB proxy enforces allowlist, cache, budget and independent image failures', async () => {
  let calls = 0; const h = await harness({ tmdb: { apiKey: 'fixture-key', rateLimit: 3, budget: 2, cacheTtlMs: 60000, cacheMaxEntries: 2, maxResponseBytes: 10000 }, fetchImpl: async (url) => { calls += 1; if (String(url).includes('image.tmdb.org')) throw new Error('image fixture down'); return new Response(JSON.stringify({ id: 1, title: 'fixture' }), { status: 200, headers: { 'content-type': 'application/json' } }); } }); try { const first = await h.call('/v1/tmdb/movie/1?language=zh-CN'); assert.equal(first.status, 200); assert.equal((await h.call('/v1/tmdb/movie/1?language=zh-CN')).body.id, 1); assert.equal(calls, 1); assert.equal((await h.call('/v1/tmdb/https://evil.test')).status, 400); assert.equal((await h.call('/v1/tmdb/images/w500/%2e%2e%2fevil')).status, 400); assert.equal((await h.call('/v1/tmdb/images/w500/poster.jpg')).status, 504); } finally { await h.close(); }
});

test('TMDB response limit stops reading once the configured bound is crossed', async () => {
  let cancelled = false; const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(2048)); controller.enqueue(new Uint8Array(2048)); }, cancel() { cancelled = true; } });
  const h = await harness({ tmdb: { apiKey: 'fixture-key', maxResponseBytes: 1024 }, fetchImpl: async () => new Response(body, { status: 200 }) });
  try { assert.equal((await h.call('/v1/tmdb/movie/2')).status, 502); assert.equal(cancelled, true); } finally { await h.close(); }
});

test('TMDB proxy accepts TV year filters, explicit image resources and exposes retry hints', async () => {
  let calls = 0;
  const h = await harness({ tmdb: { apiKey: 'fixture-key' }, fetchImpl: async (url) => {
    calls += 1;
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/search/tv')) return new Response(JSON.stringify({ results: [{ id: 2, name: 'Fixture', first_air_date: '2020-01-01' }] }), { status: 200 });
    if (parsed.pathname.endsWith('/movie/1/images')) return new Response(JSON.stringify({ posters: [], backdrops: [] }), { status: 200 });
    if (parsed.pathname.endsWith('/search/movie')) return new Response(JSON.stringify({ status_message: 'busy' }), { status: 429, headers: { 'retry-after': '0' } });
    return new Response(JSON.stringify({ id: 1 }), { status: 200 });
  } });
  try {
    const tv = await h.call('/v1/tmdb/search/tv?query=Fixture&first_air_date_year=2020');
    assert.equal(tv.status, 200); assert.equal(tv.body.results[0].id, 2);
    assert.equal((await h.call('/v1/tmdb/movie/1/images')).status, 200);
    const limited = await h.call('/v1/tmdb/search/movie?query=Fixture');
    assert.equal(limited.status, 429); assert.equal(limited.headers.get('retry-after'), '1'); assert.ok(calls >= 4);
  } finally { await h.close(); }
});

test('development and test keep their documented database defaults', () => {
  const saved = process.env.CLOUD_DB_PATH;
  try {
    delete process.env.CLOUD_DB_PATH;
    const inMemory = createApp({ environment: 'test' }); assert.equal(inMemory.config.dbPath, ':memory:'); inMemory.db.close();
    assert.ok(loadConfig({ environment: 'development' }).dbPath.endsWith('cloud-development.sqlite'));
    const dir = mkdtempSync(join(tmpdir(), 'lumora-env-')); const file = join(dir, 'from-env.sqlite');
    process.env.CLOUD_DB_PATH = file;
    const fromEnv = createApp({ environment: 'development' }); assert.equal(fromEnv.config.dbPath, file); fromEnv.db.close();
    rmSync(dir, { recursive: true, force: true });
  } finally { if (saved === undefined) delete process.env.CLOUD_DB_PATH; else process.env.CLOUD_DB_PATH = saved; }
});

test('an explicit database path is never overridden by :memory: and creates the persistent schema', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-db-')); const file = join(dir, 'cloud-development.sqlite');
  try {
    const app = createApp({ environment: 'development', dbPath: file });
    assert.equal(app.config.dbPath, file);
    const tables = app.db.prepare("select name from sqlite_master where type='table'").all().map((row) => row.name);
    app.db.close();
    assert.equal(existsSync(file), true);
    for (const expected of ['users', 'sessions', 'email_actions', 'watch_events', 'sync_changes', 'idempotency_keys']) assert.ok(tables.includes(expected), `missing table ${expected}`);
  } finally { rmSync(dirname(file), { recursive: true, force: true }); }
});

test('production fails closed when the database path is missing or in memory', () => {
  const saved = process.env.CLOUD_DB_PATH;
  try {
    delete process.env.CLOUD_DB_PATH;
    assert.throws(() => createApp({ environment: 'production' }), /production database path must be explicit/);
    assert.throws(() => createApp({ environment: 'production', dbPath: ':memory:' }), /production database path must be a persistent file/);
    assert.throws(() => loadConfig({ environment: 'production', dbPath: 'file::memory:?cache=shared' }), /persistent file/);
    assert.throws(() => loadConfig({ environment: 'production', dbPath: 'cloud-development.sqlite' }), /production database path/);
  } finally { if (saved === undefined) delete process.env.CLOUD_DB_PATH; else process.env.CLOUD_DB_PATH = saved; }
});

function capture() {
  const lines = [];
  const sink = { error: (line) => lines.push(line), warn: (line) => lines.push(line), log: (line) => lines.push(line) };
  return { lines, sink };
}

test('the logger redacts secrets by key and by value while keeping correlation ids intact', () => {
  const { lines, sink } = capture();
  const log = createLogger('debug', sink);
  log('info', 'login attempt for alice@example.test', {
    password: 'correct horse battery staple',
    access_token: 'eyJhbGciOiJIUzI1NiJ9.cGF5bG9hZA.c2lnbmF0dXJl',
    nested: { authorization: 'Bearer abcdefghijklmnop', cookie: 'sid=deadbeef' },
    user: { id: 'e508865e-eb57-42aa-ac4a-4de307d5548d', email: 'alice@example.test' },
    note: 'raw token Bm3xQ9zLp2RtVk7YwSd4Gh6Jn8Kc1Fb5aZ leaked',
    digest: '0e3356db87ac02f2b2b9af1d136b0645a7bbd17024d67ba05a453bc920227a53',
    step: 'restored_database_serves_requests',
  });
  const text = lines.join('\n');
  for (const secret of ['correct horse battery staple', 'eyJhbGciOiJIUzI1NiJ9', 'abcdefghijklmnop', 'deadbeef', 'alice@example.test', 'Bm3xQ9zLp2RtVk7YwSd4Gh6Jn8Kc1Fb5aZ']) {
    assert.equal(text.includes(secret), false, `leaked: ${secret}`);
  }
  // 反向要求：校验值与标识符必须原样保留，否则日志失去诊断价值（这是实际踩过的误报）
  assert.ok(text.includes('0e3356db87ac02f2b2b9af1d136b0645a7bbd17024d67ba05a453bc920227a53'), 'sha256 digest must survive redaction');
  assert.ok(text.includes('restored_database_serves_requests'), 'snake_case identifiers must survive redaction');
  assert.ok(text.includes('[REDACTED]'));
  assert.ok(text.includes('[EMAIL]'));
  assert.ok(text.includes('e508865e-eb57-42aa-ac4a-4de307d5548d'), 'UUID must survive so incidents stay correlatable');
  const record = JSON.parse(lines[0]);
  assert.equal(record.level, 'info'); assert.equal(record.msg.startsWith('login attempt for [EMAIL]'), true);
  assert.equal(record.password, '[REDACTED]'); assert.equal(record.nested.cookie, '[REDACTED]'); assert.ok(record.ts);
});

test('the logger survives hostile input and honours the level threshold', () => {
  const { lines, sink } = capture();
  const log = createLogger('info', sink);
  const circular = { name: 'x' }; circular.self = circular;
  const hostile = { circular, big: 10n, nothing: undefined, fn() {}, sym: Symbol('s'), map: new Map([['token', 'zzz']]), set: new Set([1]) };
  Object.defineProperty(hostile, 'boom', { enumerable: true, get() { throw new Error('getter exploded'); } });
  assert.doesNotThrow(() => log('info', 'hostile', hostile));
  assert.doesNotThrow(() => log('error', 'with error', { error: Object.assign(new Error('bad thing'), { status: 500 }) }));
  assert.doesNotThrow(() => log('debug', 'below threshold', { secret: 'must not appear' }));
  assert.equal(lines.length, 2);
  const record = JSON.parse(lines[0]);
  assert.equal(record.circular.self, '[Circular]'); assert.equal(record.big, '10n'); assert.equal(record.boom, '[Unreadable]');
  assert.equal(record.map.token, '[REDACTED]'); assert.equal(record.nothing, '[undefined]'); assert.equal(record.fn, '[Function]');
  const failed = JSON.parse(lines[1]);
  assert.equal(failed.level, 'error'); assert.equal(failed.error.message, 'bad thing'); assert.equal(failed.error.status, 500);
});

test('the app emits exactly one redacted access line per request and never logs credentials or query strings', async () => {
  const { lines, sink } = capture();
  const h = await harness({ log: createLogger('info', sink) });
  try {
    const access = await account(h, 'log-check@example.test');
    lines.length = 0;
    const page = await h.call('/v1/sync?limit=7', { headers: { authorization: `Bearer ${access}` } });
    assert.equal(page.status, 200);
    assert.equal(lines.length, 1);
    const record = JSON.parse(lines[0]);
    assert.equal(record.msg, 'request'); assert.equal(record.method, 'GET');
    assert.equal(record.path, '/v1/sync', 'query string must never reach the log');
    assert.equal(record.status, 200); assert.ok(record.user_id); assert.equal(typeof record.duration_ms, 'number');
    // 带凭据的查询串同样不得落盘（即使请求本身被拒）
    lines.length = 0;
    assert.equal((await h.call('/v1/sync?cursor=secretcursorvalue', { headers: { authorization: `Bearer ${access}` } })).status, 400);
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).path, '/v1/sync');
    const text = lines.join('\n');
    for (const secret of [access, 'secretcursorvalue', 'log-check@example.test']) assert.equal(text.includes(secret), false, `leaked: ${secret}`);
  } finally { await h.close(); }
});

test('a rejected request still produces a redacted access line and an error line', async () => {
  const { lines, sink } = capture();
  const h = await harness({ log: createLogger('info', sink) });
  try {
    lines.length = 0;
    const broken = await h.call('/v1/auth/login', { method: 'POST', body: '{not json' });
    assert.equal(broken.status, 400);
    const levels = lines.map((line) => JSON.parse(line).level);
    assert.deepEqual(levels, ['error', 'info']);
    const error = JSON.parse(lines[0]); const access = JSON.parse(lines[1]);
    assert.equal(error.msg, 'request_failed'); assert.equal(error.status, 400); assert.equal(access.status, 400);
  } finally { await h.close(); }
});

test('retention prunes stale rows, keeps live state, and keeps the latest change of every entity', () => {
  const db = openDatabase(':memory:');
  const DAY = 86400000; const at = 1_800_000_000_000;
  try {
    db.prepare('INSERT INTO users (id,email_normalized,password_hash,created_at) VALUES (?,?,?,?)').run('u1', 'a@example.test', 'x', at - 400 * DAY);
    db.prepare('INSERT INTO sessions (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)').run('s-old', 'u1', 'th1', at - 100 * DAY, at - 200 * DAY);
    db.prepare('INSERT INTO sessions (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)').run('s-recent-expired', 'u1', 'th2', at - 1 * DAY, at - 8 * DAY);
    db.prepare('INSERT INTO sessions (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)').run('s-live', 'u1', 'th3', at + 10 * DAY, at - 1 * DAY);
    db.prepare('INSERT INTO email_actions (id,user_id,purpose,token_hash,expires_at,created_at) VALUES (?,?,?,?,?,?)').run('ea-old', 'u1', 'verify', 'h1', at - 30 * DAY, at - 31 * DAY);
    db.prepare('INSERT INTO email_actions (id,user_id,purpose,token_hash,expires_at,created_at) VALUES (?,?,?,?,?,?)').run('ea-live', 'u1', 'reset', 'h2', at + 1 * DAY, at);
    db.prepare('INSERT INTO idempotency_keys (user_id,key,request_hash,response_json,created_at) VALUES (?,?,?,?,?)').run('u1', 'k-old', 'r', '{}', at - 30 * DAY);
    db.prepare('INSERT INTO idempotency_keys (user_id,key,request_hash,response_json,created_at) VALUES (?,?,?,?,?)').run('u1', 'k-live', 'r', '{}', at - 1 * DAY);
    const change = (sequence, entity, revision, createdAt) => db.prepare('INSERT INTO sync_changes (sequence,user_id,entity_id,revision,payload_json,deleted_at,created_at) VALUES (?,?,?,?,?,?,?)').run(sequence, 'u1', entity, revision, JSON.stringify({ id: entity, revision }), null, createdAt);
    change(1, 'e1', 1, at - 100 * DAY); change(2, 'e1', 2, at - 90 * DAY); change(3, 'e1', 3, at - 1 * DAY);
    change(4, 'e2', 1, at - 100 * DAY);

    const result = pruneDatabase(db, { clock: () => at });
    assert.equal(result.sessions, 1); assert.equal(result.email_actions, 1); assert.equal(result.idempotency_keys, 1);
    assert.equal(result.sync_changes, 2); assert.equal(result.watermarks, 1);

    assert.deepEqual(db.prepare('SELECT id FROM sessions ORDER BY id').all().map((row) => row.id), ['s-live', 's-recent-expired']);
    assert.deepEqual(db.prepare('SELECT id FROM email_actions ORDER BY id').all().map((row) => row.id), ['ea-live']);
    assert.deepEqual(db.prepare('SELECT key FROM idempotency_keys ORDER BY key').all().map((row) => row.key), ['k-live']);
    // e1 只保留最新一条；e2 的唯一一条虽已超期也必须保留，否则全量重放会丢这个实体
    assert.deepEqual(db.prepare('SELECT sequence FROM sync_changes ORDER BY sequence').all().map((row) => row.sequence), [3, 4]);
    assert.equal(watermarkOf(db, 'u1'), 2);
    // 幂等：再跑一次不应再删掉任何「当前状态」
    assert.equal(pruneDatabase(db, { clock: () => at }).sync_changes, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sync_changes').get().n, 2);
  } finally { db.close(); }
});

test('a cursor below the pruning watermark fails explicitly instead of silently skipping changes', () => {
  const db = openDatabase(':memory:');
  try {
    db.prepare('INSERT INTO users (id,email_normalized,password_hash,created_at) VALUES (?,?,?,?)').run('u1', 'a@example.test', 'x', Date.now());
    const sync = createSync(db);
    const base = { work_ref: 'tmdb:movie:1', event_type: 'started', occurred_at: 1 };
    assert.equal(sync.write('u1', 'event_first1', base, { 'idempotency-key': 'key-0000001' }).status, 201);
    assert.equal(sync.write('u1', 'event_first1', { ...base, position_sec: 5 }, { 'idempotency-key': 'key-0000002', 'if-match': '1' }).status, 200);
    assert.equal(sync.write('u1', 'event_other1', base, { 'idempotency-key': 'key-0000003' }).status, 201);

    const cursor = sync.list('u1', null, 1).next_cursor; assert.ok(cursor);
    assert.equal(pruneDatabase(db, { syncChangesMs: 0 }).sync_changes, 1);
    assert.equal(watermarkOf(db, 'u1'), 1);
    assert.equal(sync.list('u1', cursor, 50).error, undefined, 'cursor equal to the watermark is still valid');

    assert.equal(sync.write('u1', 'event_first1', { ...base, position_sec: 9 }, { 'idempotency-key': 'key-0000004', 'if-match': '2' }).status, 200);
    assert.equal(pruneDatabase(db, { syncChangesMs: 0 }).sync_changes, 1);
    assert.equal(watermarkOf(db, 'u1'), 2);
    assert.equal(sync.list('u1', cursor, 50).error, 'cursor_expired');

    // 全量重放仍然能拿到每个实体的最终状态
    const resync = sync.list('u1', null, 50);
    assert.equal(resync.error, undefined);
    assert.equal(resync.items.length, 2);
    assert.equal(resync.items.find((item) => item.id === 'event_first1').position_sec, 9);
    assert.equal(resync.items.find((item) => item.id === 'event_other1').revision, 1);
  } finally { db.close(); }
});

test('backup yields a verifiable snapshot and the restore drill proves it is actually usable', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-backup-'));
  const dbPath = join(dir, 'cloud-development.sqlite');
  const h = await harness({ environment: 'development', dbPath });
  try {
    const access = await account(h, 'backup@example.test');
    const written = await h.call('/v1/sync/watch-events/event_backup1', {
      method: 'PUT',
      headers: { authorization: `Bearer ${access}`, 'idempotency-key': 'backup-key-001' },
      body: JSON.stringify({ work_ref: 'tmdb:movie:157336', event_type: 'progress', position_sec: 42, occurred_at: Date.now() }),
    });
    assert.equal(written.status, 201);
  } finally {
    await h.close();
  }

  const manifest = backupDatabase({ dbPath, destination: join(dir, 'backups') });
  assert.match(manifest.sha256, /^[0-9a-f]{64}$/);
  assert.equal(manifest.integrity_check, 'ok');
  assert.equal(manifest.counts.users, 1);
  assert.equal(manifest.counts.watch_events, 1);
  assert.equal(manifest.counts.sync_changes, 1);
  assert.equal(existsSync(manifest.file), true);
  assert.equal(existsSync(`${manifest.file}.manifest.json`), true);

  const drill = await restoreDrill({ backupFile: manifest.file });
  assert.equal(drill.ok, true, `restore drill failed: ${JSON.stringify(drill.steps)}`);
  assert.deepEqual(drill.steps.map((step) => step.step), [
    'checksum_matches_manifest', 'integrity_check_ok', 'row_counts_match_manifest', 'restored_database_serves_requests', 'users_preserved',
  ]);

  // 负向对照：篡改 manifest 的 sha256 后演练必须失败，证明它不是走过场
  const tampered = join(dir, 'tampered.manifest.json');
  writeFileSync(tampered, JSON.stringify({ ...manifest, sha256: 'deadbeef'.repeat(8) }));
  await assert.rejects(() => restoreDrill({ backupFile: manifest.file, manifestPath: tampered }), /checksum does not match/);

  rmSync(dir, { recursive: true, force: true });
});

// 测试专用假密钥：仅用于本地/服务器回归，不是任何环境的真实密钥
const TEST_CURSOR_SECRET = 'lumora-test-cursor-secret-not-a-real-key-0001';
const PASSWORD = 'correct horse battery staple';

/** 写入两条事件并返回指向第一条之后的游标。 */
async function seedAndCursor(instance, email) {
  const access = await account(instance, email);
  const headers = (key) => ({ authorization: `Bearer ${access}`, 'idempotency-key': key });
  const base = { work_ref: 'tmdb:movie:1', event_type: 'started', occurred_at: 1 };
  assert.equal((await instance.call('/v1/sync/watch-events/event_restart1', { method: 'PUT', headers: headers('restart-key-001'), body: JSON.stringify(base) })).status, 201);
  assert.equal((await instance.call('/v1/sync/watch-events/event_restart2', { method: 'PUT', headers: headers('restart-key-002'), body: JSON.stringify({ ...base, work_ref: 'tmdb:movie:2' }) })).status, 201);
  const page = await instance.call('/v1/sync?limit=1', { headers: { authorization: `Bearer ${access}` } });
  assert.ok(page.body.next_cursor);
  return { access, cursor: page.body.next_cursor };
}

test('a persistent cursor secret keeps cursors valid across process restarts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-cursor-'));
  const dbPath = join(dir, 'cursor.sqlite');
  try {
    const first = await harness({ environment: 'development', dbPath, cursorSecret: TEST_CURSOR_SECRET });
    let cursor;
    try {
      assert.equal(first.app.config.cursorKeySource, 'env');
      ({ cursor } = await seedAndCursor(first, 'cursor-restart@example.test'));
    } finally { await first.close(); }

    // 模拟进程重启：同一个库、同一把密钥，全新实例
    const second = await harness({ environment: 'development', dbPath, cursorSecret: TEST_CURSOR_SECRET });
    try {
      const access = (await second.call('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email: 'cursor-restart@example.test', password: PASSWORD }) })).body.access_token;
      const continued = await second.call(`/v1/sync?cursor=${encodeURIComponent(cursor)}`, { headers: { authorization: `Bearer ${access}` } });
      assert.equal(continued.status, 200, `expected continuation, got ${JSON.stringify(continued.body)}`);
      assert.equal(continued.body.items.length, 1);
      assert.equal(continued.body.items[0].id, 'event_restart2');
    } finally { await second.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('without a persistent secret a cursor dies with the process that issued it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-cursor-ephemeral-'));
  const dbPath = join(dir, 'cursor.sqlite');
  try {
    const first = await harness({ environment: 'development', dbPath });
    let cursor;
    try {
      assert.equal(first.app.config.cursorKeySource, 'ephemeral');
      ({ cursor } = await seedAndCursor(first, 'cursor-ephemeral@example.test'));
    } finally { await first.close(); }

    const second = await harness({ environment: 'development', dbPath });
    try {
      const access = (await second.call('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email: 'cursor-ephemeral@example.test', password: PASSWORD }) })).body.access_token;
      const rejected = await second.call(`/v1/sync?cursor=${encodeURIComponent(cursor)}`, { headers: { authorization: `Bearer ${access}` } });
      // 这就是重启失效缺陷的精确表现：不是静默漏数据，而是显式 cursor_expired
      assert.equal(rejected.status, 400);
      assert.equal(rejected.body.error, 'cursor_expired');
      // 全量重放必须仍然可用，否则客户端就没有恢复路径
      const resync = await second.call('/v1/sync', { headers: { authorization: `Bearer ${access}` } });
      assert.equal(resync.status, 200);
      assert.equal(resync.body.items.length, 2);
    } finally { await second.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('production refuses to start without a strong cursor secret', () => {
  const saved = { tls: process.env.CLOUD_TLS_TERMINATED, secret: process.env.CLOUD_CURSOR_SECRET, db: process.env.CLOUD_DB_PATH, smtpHost: process.env.CLOUD_SMTP_HOST, smtpFrom: process.env.CLOUD_SMTP_FROM };
  try {
    process.env.CLOUD_TLS_TERMINATED = 'true';
    // production 另有邮件闸门（见后续用例）；本用例只验游标密钥，故先显式满足它
    process.env.CLOUD_SMTP_HOST = 'smtp.example.test'; process.env.CLOUD_SMTP_FROM = 'noreply@lumora.test';
    delete process.env.CLOUD_CURSOR_SECRET;
    delete process.env.CLOUD_DB_PATH;
    const base = { environment: 'production', dbPath: '/var/lib/lumora-cloud/cloud-production.sqlite', host: '127.0.0.1' };
    assert.throws(() => loadConfig(base), /CLOUD_CURSOR_SECRET is required in production/);
    assert.throws(() => loadConfig({ ...base, cursorSecret: '' }), /CLOUD_CURSOR_SECRET is required in production/);
    assert.throws(() => loadConfig({ ...base, cursorSecret: 'too-short' }), /at least 32 characters/);
    assert.throws(() => loadConfig({ ...base, cursorSecret: 'x'.repeat(31) }), /at least 32 characters/);
    assert.equal(loadConfig({ ...base, cursorSecret: TEST_CURSOR_SECRET }).cursorKeySource, 'env');
    // development 允许缺省，但必须如实标记为 ephemeral
    assert.equal(loadConfig({ environment: 'development', dbPath: '/tmp/x.sqlite' }).cursorKeySource, 'ephemeral');
  } finally {
    if (saved.tls === undefined) delete process.env.CLOUD_TLS_TERMINATED; else process.env.CLOUD_TLS_TERMINATED = saved.tls;
    if (saved.secret === undefined) delete process.env.CLOUD_CURSOR_SECRET; else process.env.CLOUD_CURSOR_SECRET = saved.secret;
    if (saved.db === undefined) delete process.env.CLOUD_DB_PATH; else process.env.CLOUD_DB_PATH = saved.db;
    if (saved.smtpHost === undefined) delete process.env.CLOUD_SMTP_HOST; else process.env.CLOUD_SMTP_HOST = saved.smtpHost;
    if (saved.smtpFrom === undefined) delete process.env.CLOUD_SMTP_FROM; else process.env.CLOUD_SMTP_FROM = saved.smtpFrom;
  }
});

test('the cursor secret never enters the config object or any log line', async () => {
  const { lines, sink } = capture();
  const app = createApp({ environment: 'development', dbPath: ':memory:', cursorSecret: TEST_CURSOR_SECRET, log: createLogger('debug', sink) });
  const server = createServer(app.handler);
  try {
    assert.equal(app.config.cursorKeySource, 'env');
    const serialized = JSON.stringify(app.config);
    assert.equal(serialized.includes(TEST_CURSOR_SECRET), false, 'raw secret must not be reachable from app.config');
    assert.equal(serialized.includes('Buffer'), false, 'derived key buffer must not be reachable from app.config');
    assert.equal(serialized.includes('"cursorKey"'), false, 'no cursorKey field may exist on config');
    assert.equal(serialized.includes('"cursorSecret"'), false, 'config may only expose cursorKeySource, never the secret');

    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    await fetch(`http://127.0.0.1:${server.address().port}/healthz`);
  } finally {
    await new Promise((done) => server.close(done));
    app.db.close();
  }
  const text = lines.join('\n');
  assert.ok(text.includes('"msg":"request"'), 'sanity: logs were actually produced');
  assert.equal(text.includes(TEST_CURSOR_SECRET), false, 'raw secret leaked into logs');
  assert.equal(text.includes(createHash('sha256').update(TEST_CURSOR_SECRET).digest('hex')), false, 'derived HMAC key leaked into logs');
  assert.equal(text.includes(createHash('sha256').update(TEST_CURSOR_SECRET).digest('base64url')), false, 'derived HMAC key leaked into logs');
});

// ───────────────────────── 协议增补：分页 / 墓碑 / 并发 / 身份 / 邮件 / 解析 / 运维 ─────────────────────────

test('pagination always exposes an end cursor so a full replay can resume incrementally (G-1)', async () => {
  const h = await harness(); try {
    const access = await account(h, 'page@example.test'); const auth = { authorization: `Bearer ${access}` };
    for (let i = 0; i < 3; i += 1) {
      const res = await h.call(`/v1/sync/watch-events/evt-page-000${i}`, { method: 'PUT', headers: { ...auth, 'idempotency-key': `page-key-${i}` }, body: JSON.stringify({ work_ref: `w${i}`, event_type: 'started', occurred_at: 1000 + i }) });
      assert.ok([200, 201].includes(res.status), `write ${i} -> ${res.status}`);
    }
    const first = await h.call('/v1/sync?limit=2', { headers: auth });
    assert.equal(first.status, 200); assert.equal(first.body.items.length, 2); assert.equal(first.body.has_more, true);
    assert.ok(first.body.next_cursor); assert.equal(typeof first.body.snapshot_through, 'number');
    const second = await h.call(`/v1/sync?limit=2&cursor=${encodeURIComponent(first.body.next_cursor)}`, { headers: auth });
    assert.equal(second.body.items.length, 1); assert.equal(second.body.has_more, false); assert.equal(second.body.next_cursor, null);
    assert.ok(second.body.end_cursor, 'tail page must still carry end_cursor'); assert.equal(second.body.snapshot_through, null);
    const resumed = await h.call(`/v1/sync?cursor=${encodeURIComponent(second.body.end_cursor)}`, { headers: auth });
    assert.equal(resumed.status, 200); assert.equal(resumed.body.items.length, 0, 'end_cursor must resume cleanly with no replay');
  } finally { await h.close(); }
});

test('deletion is a durable tombstone that survives a full replay', async () => {
  const h = await harness(); try {
    const access = await account(h, 'tomb@example.test'); const auth = { authorization: `Bearer ${access}` };
    const created = await h.call('/v1/sync/watch-events/evt-tomb-0001', { method: 'PUT', headers: { ...auth, 'idempotency-key': 'tomb-key-a' }, body: JSON.stringify({ work_ref: 'w', event_type: 'started', occurred_at: 1000 }) });
    assert.equal(created.status, 201);
    const removed = await h.call('/v1/sync/watch-events/evt-tomb-0001', { method: 'DELETE', headers: { ...auth, 'idempotency-key': 'tomb-key-b', 'if-match': String(created.body.revision) } });
    assert.equal(removed.status, 200); assert.ok(removed.body.deleted_at);
    const replay = await h.call('/v1/sync', { headers: auth });
    // 同一实体可能同时存在创建行与删除行（保留策略未剪枝前），墓碑取最后一条变更
    const item = replay.body.items.filter((row) => row.id === 'evt-tomb-0001').at(-1);
    assert.ok(item.deleted_at, 'tombstone must be delivered on replay'); assert.equal(item.revision, created.body.revision + 1);
  } finally { await h.close(); }
});

test('stale revisions are rejected without appending a change row', async () => {
  const h = await harness(); try {
    const access = await account(h, 'conflict@example.test'); const auth = { authorization: `Bearer ${access}` };
    await h.call('/v1/sync/watch-events/evt-conf-0001', { method: 'PUT', headers: { ...auth, 'idempotency-key': 'conf-key-a' }, body: JSON.stringify({ work_ref: 'w', event_type: 'started', occurred_at: 1000 }) });
    const stale = await h.call('/v1/sync/watch-events/evt-conf-0001', { method: 'PUT', headers: { ...auth, 'idempotency-key': 'conf-key-b', 'if-match': '99' }, body: JSON.stringify({ work_ref: 'w', event_type: 'progress', occurred_at: 1001 }) });
    assert.equal(stale.status, 409); assert.equal(stale.body.error, 'revision_conflict');
    assert.equal(h.app.db.prepare('SELECT COUNT(*) AS n FROM sync_changes').get().n, 1);
  } finally { await h.close(); }
});

test('two app instances sharing one database file keep the sequence monotonic', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-conc-')); const dbPath = join(dir, 'conc.sqlite');
  const a = await harness({ dbPath }); const b = await harness({ dbPath });
  try {
    const access = await account(a, 'conc@example.test'); const auth = { authorization: `Bearer ${access}` };
    for (let i = 0; i < 4; i += 1) {
      const target = i % 2 === 0 ? a : b;
      const res = await target.call(`/v1/sync/watch-events/evt-conc-000${i}`, { method: 'PUT', headers: { ...auth, 'idempotency-key': `conc-key-${i}` }, body: JSON.stringify({ work_ref: `w${i}`, event_type: 'progress', occurred_at: 2000 + i }) });
      assert.ok([200, 201].includes(res.status), `write ${i} -> ${res.status}`);
    }
    const rows = a.app.db.prepare('SELECT sequence FROM sync_changes ORDER BY sequence').all();
    assert.equal(rows.length, 4);
    for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i].sequence > rows[i - 1].sequence);
    assert.equal((await b.call('/v1/sync', { headers: auth })).body.items.length, 4, 'both connections see every change');
  } finally { await a.close(); await b.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('health and readiness expose build identity without leaking secrets', async () => {
  const h = await harness(); try {
    const health = await h.call('/healthz'); const ready = await h.call('/readyz');
    assert.equal(health.status, 200); assert.match(health.body.version, /^\d+\.\d+\.\d+$/); assert.match(health.body.build, /^[0-9a-f]{16}$/);
    assert.equal(ready.status, 200); assert.equal(ready.body.checks.database, 'ok'); assert.equal(ready.body.checks.cursor_key, 'ephemeral');
    assert.equal(JSON.stringify(ready.body).toLowerCase().includes('secret'), false);
  } finally { await h.close(); }
});

test('smtp adapter refuses a plaintext STARTTLS downgrade instead of sending credentials in clear', async () => {
  const seen = [];
  const server = netServer((socket) => {
    socket.write('220 fake ESMTP\r\n');
    socket.on('data', (chunk) => {
      for (const line of String(chunk).split('\r\n')) {
        if (!line.trim()) continue; seen.push(line);
        if (/^EHLO/i.test(line)) socket.write('250-fake\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (/^STARTTLS/i.test(line)) socket.write('500 not supported\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const adapter = new SmtpEmailAdapter({ host: '127.0.0.1', port: server.address().port, secure: false, user: 'u', from: 'noreply@lumora.test' }, { resolveRecipient: async () => 'user@example.test', env: { CLOUD_SMTP_PASSWORD: 'topsecret' } });
    await assert.rejects(() => adapter.send({ purpose: 'verify', userId: 'u1', token: 'tok' }), /smtp_unexpected_reply_500/);
    assert.equal(seen.some((line) => /^AUTH/i.test(line)), false, 'must not authenticate before TLS is established');
    assert.equal(seen.some((line) => line.includes('topsecret')), false);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('smtp message is MIME-encoded and refuses to auth without a password', () => {
  const adapter = new SmtpEmailAdapter({ host: 'h', port: 587, secure: true, user: 'u', from: 'noreply@lumora.test' }, { env: { CLOUD_SMTP_PASSWORD: 'p@ss' }, publicBaseUrl: 'https://cloud.example.test' });
  const message = adapter.compose({ purpose: 'verify', token: 'abc' }, 'user@example.test');
  assert.match(message, /Subject: =\?UTF-8\?B\?/); assert.match(message, /Content-Transfer-Encoding: base64/);
  assert.ok(message.includes('To: user@example.test')); assert.equal(message.includes('p@ss'), false);
  assert.match(adapter.authLine(), /^AUTH PLAIN /);
  assert.throws(() => new SmtpEmailAdapter({ host: 'h', user: 'u', from: 'f' }, { env: {} }).authLine(), /smtp_password_missing/);
  return assert.rejects(() => adapter.send({ purpose: 'verify', token: 'x' }), /email_recipient_unresolved/);
});

test('doh resolver fails over between endpoints and caches the answer', async () => {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    if (url.includes('first')) return { ok: false, status: 503 };
    return { ok: true, json: async () => ({ Answer: [{ type: 1, data: '1.2.3.4' }, { type: 5, data: 'alias' }] }) };
  };
  const resolve = createDohResolver({ endpoints: ['https://first/dns-query', 'https://second/dns-query'], fetchImpl });
  assert.deepEqual(await resolve('api.themoviedb.org'), ['1.2.3.4']);
  assert.deepEqual(await resolve('api.themoviedb.org'), ['1.2.3.4']);
  assert.equal(calls, 2, 'second lookup must hit the cache');
  assert.throws(() => loadConfig({ environment: 'test', tmdb: { resolveMode: 'bogus' } }), /TMDB_RESOLVE_MODE/);
  assert.equal(loadConfig({ environment: 'test' }).tmdb.resolveMode, 'system');
});

test('production refuses to start without a real mail delivery path', () => {
  const saved = { ...process.env };
  try {
    process.env.CLOUD_TLS_TERMINATED = 'true'; process.env.CLOUD_CURSOR_SECRET = 'c'.repeat(48);
    delete process.env.CLOUD_SMTP_HOST; delete process.env.CLOUD_SMTP_FROM;
    assert.throws(() => loadConfig({ environment: 'production', dbPath: '/srv/lumora/cloud.sqlite', host: '127.0.0.1' }), /CLOUD_SMTP_HOST/);
  } finally { for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]; Object.assign(process.env, saved); }
});

test('maintenance enforces the capacity gate and writes a heartbeat on success', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-ops-')); const dbPath = join(dir, 'ops.sqlite');
  const db = openDatabase(dbPath); db.close();
  const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'maintenance.mjs');
  const base = { ...process.env, CLOUD_ENV: 'development', CLOUD_DB_PATH: dbPath, CLOUD_BACKUP_DIR: join(dir, 'backups'), CLOUD_DATA_DIR: dir, CLOUD_LOG_LEVEL: 'error' };
  try {
    assert.equal(spawnSync(process.execPath, [script], { env: { ...base, CLOUD_MIN_FREE_MB: '1048576' }, encoding: 'utf8' }).status, 3);
    assert.equal(existsSync(join(dir, 'ops', 'last-failure.json')), true);
    const ok = spawnSync(process.execPath, [script], { env: { ...base, CLOUD_MIN_FREE_MB: '64' }, encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr || ok.stdout);
    assert.equal(existsSync(join(dir, 'ops', 'last-success.json')), true);
    assert.equal(readdirSync(join(dir, 'backups')).filter((name) => name.startsWith('run-')).length, 1);
    const heartbeat = JSON.parse(readFileSync(join(dir, 'ops', 'last-success.json'), 'utf8'));
    assert.equal(heartbeat.retention.ok, true, 'retention budget must be reported');
    assert.deepEqual(heartbeat.backups_incomplete, [], 'a clean run leaves no incomplete run dirs');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('maintenance --check detects never/stale/fresh without touching the database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-chk-')); const dbPath = join(dir, 'chk.sqlite');
  const db = openDatabase(dbPath); db.close();
  const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'maintenance.mjs');
  const env = { ...process.env, CLOUD_ENV: 'development', CLOUD_DB_PATH: dbPath, CLOUD_BACKUP_DIR: join(dir, 'backups'), CLOUD_DATA_DIR: dir, CLOUD_MIN_FREE_MB: '64', CLOUD_LOG_LEVEL: 'error' };
  const before = statSync(dbPath).mtimeMs;
  try {
    const never = spawnSync(process.execPath, [script, '--check'], { env, encoding: 'utf8' });
    assert.equal(never.status, 5, 'no heartbeat must be an explicit failure, not a silent pass');
    mkdirSync(join(dir, 'ops'), { recursive: true });
    writeFileSync(join(dir, 'ops', 'last-success.json'), JSON.stringify({ at: new Date(Date.now() - 40 * 3600 * 1000).toISOString() }));
    assert.equal(spawnSync(process.execPath, [script, '--check'], { env, encoding: 'utf8' }).status, 5, '40h-old heartbeat is stale');
    writeFileSync(join(dir, 'ops', 'last-success.json'), JSON.stringify({ at: new Date().toISOString() }));
    const fresh = spawnSync(process.execPath, [script, '--check'], { env, encoding: 'utf8' });
    assert.equal(fresh.status, 0, fresh.stderr || fresh.stdout);
    assert.equal(readFileSync(join(dir, 'ops', 'last-check.json'), 'utf8').includes('backup_fresh'), true);
    assert.equal(statSync(dbPath).mtimeMs, before, 'check mode must not write to the database');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('maintenance survives a data directory that does not exist yet (first install)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumora-ops-new-')); const dbPath = join(dir, 'ops.sqlite');
  const db = openDatabase(dbPath); db.close();
  const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'maintenance.mjs');
  const nested = join(dir, 'var', 'lib', 'lumora-cloud');
  const env = { ...process.env, CLOUD_ENV: 'development', CLOUD_DB_PATH: dbPath, CLOUD_BACKUP_DIR: join(dir, 'backups'), CLOUD_DATA_DIR: nested, CLOUD_MIN_FREE_MB: '64', CLOUD_LOG_LEVEL: 'error' };
  try {
    const run = spawnSync(process.execPath, [script], { env, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.equal(existsSync(join(nested, 'ops', 'last-success.json')), true, 'heartbeat must land in the data directory once it is created');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
