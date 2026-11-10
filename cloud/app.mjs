import { createHash, randomUUID } from 'node:crypto';
import { createAuth } from './auth.mjs';
import { buildInfo } from './buildinfo.mjs';
import { loadConfig } from './config.mjs';
import { openDatabase } from './db.mjs';
import { createDohResolver } from './doh.mjs';
import { LocalMailboxEmailAdapter, ProviderEmailAdapter, SmtpEmailAdapter, TestEmailAdapter } from './email.mjs';
import { createLogger } from './logger.mjs';
import { createSync } from './sync.mjs';
import { createTmdbProxy } from './tmdb.mjs';

const json = (res, status, value, extra = {}) => { const body = JSON.stringify(value); res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }); res.end(body); };
async function bodyOf(req, max) { let bytes = 0; const chunks = []; for await (const chunk of req) { bytes += chunk.length; if (bytes > max) throw Object.assign(new Error('body too large'), { status: 413 }); chunks.push(chunk); } if (!chunks.length) return {}; try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('invalid json'), { status: 400 }); } }
export function createApp(options = {}) {
  const environment = options.environment ?? 'test'; const requestedDbPath = options.dbPath ?? process.env.CLOUD_DB_PATH; const config = options.config ?? loadConfig({ environment, dbPath: requestedDbPath ?? (environment === 'test' ? ':memory:' : undefined), tmdb: options.tmdb, cursorSecret: options.cursorSecret, localMailboxEnabled: options.localMailboxEnabled, sessionTtlSec: options.sessionTtlSec, host: options.host }); const db = options.db ?? openDatabase(config.dbPath);
  const resolveRecipient = async (userId) => db.prepare("SELECT email_normalized FROM users WHERE id = ? AND status = 'active'").get(userId)?.email_normalized ?? null;
  const emailAdapter = options.emailAdapter ?? (config.localMailboxEnabled ? new LocalMailboxEmailAdapter({ resolveRecipient, publicBaseUrl: process.env.CLOUD_PUBLIC_BASE_URL ?? '' }) : config.environment === 'production' ? (config.smtp.configured ? new SmtpEmailAdapter(config.smtp, { resolveRecipient }) : new ProviderEmailAdapter()) : new TestEmailAdapter());
  const log = options.log ?? createLogger(config.logLevel); const auth = createAuth(db, { emailAdapter, sessionTtlSec: config.sessionTtlSec, clock: options.clock }); const cursorSecret = options.cursorSecret ?? process.env.CLOUD_CURSOR_SECRET ?? null; const sync = createSync(db, { cursorKey: cursorSecret ? createHash('sha256').update(cursorSecret).digest() : undefined }); const resolver = options.resolver ?? (config.tmdb.resolveMode === 'doh' ? createDohResolver() : null); const tmdb = createTmdbProxy(config.tmdb, { fetchImpl: options.fetchImpl, resolver }); const build = buildInfo(); const bootedAt = Date.now(); const authHits = new Map(); const authAllowed = (req) => { const key = `${req.socket.remoteAddress || 'unknown'}:${req.url?.split('?')[0]}`; const at = Date.now(); if (authHits.size >= 10000 && !authHits.has(key)) { for (const [k, values] of authHits) if (!values.some((value) => value > at - 60000)) authHits.delete(k); if (authHits.size >= 10000) return false; } const values = (authHits.get(key) || []).filter((value) => value > at - 60000); if (values.length >= 12) return false; values.push(at); authHits.set(key, values); return true; };
  async function handler(req, res) {
    const requestId = randomUUID(); const startedAt = Date.now();
    let status = 0; let pathname = null; let actorId = null;
    const finish = (code, value, extra) => { status = code; json(res, code, { ...value, request_id: requestId }, extra); };
    let url; try { url = new URL(req.url, `http://${req.headers.host || 'localhost'}`); pathname = url.pathname; } catch { finish(400, { error: 'invalid_request' }); log('warn', 'request', { request_id: requestId, method: req.method, path: null, status: 400, reason: 'invalid_url' }); return; }
    try {
      if (url.pathname === '/__dev/mailbox' && config.localMailboxEnabled) {
        const remote = req.socket.remoteAddress || '';
        if (!(remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1')) { finish(404, { error: 'not_found' }); return; }
        if (req.method === 'GET') { finish(200, { messages: emailAdapter.list() }); return; }
        if (req.method === 'DELETE') { finish(200, { cleared: emailAdapter.clear() }); return; }
        finish(405, { error: 'method_not_allowed' }); return;
      }
      if (req.method === 'GET' && (url.pathname === '/healthz' || url.pathname === '/readyz')) {
        // healthz = 进程活着；readyz = 能对外服务。两者都只暴露状态，不含任何秘密。
        const database = (() => { try { db.prepare('SELECT 1 AS ok').get(); return 'ok'; } catch { return 'error'; } })();
        const checks = { database, cursor_key: config.cursorKeySource === 'env' ? 'persistent' : 'ephemeral', tmdb: config.tmdb.apiKey ? 'configured' : 'not_configured' };
        const ready = database === 'ok' && (config.environment !== 'production' || config.cursorKeySource === 'env');
        if (url.pathname === '/healthz') { finish(200, { status: 'ok', environment: config.environment, version: build.version, build: build.build, uptime_s: Math.floor((Date.now() - bootedAt) / 1000) }); return; }
        finish(ready ? 200 : 503, { status: ready ? 'ready' : 'not_ready', environment: config.environment, version: build.version, build: build.build, checks });
        return;
      }
      if (url.pathname.startsWith('/v1/auth/') && !authAllowed(req)) { finish(429, { error: 'rate_limited', retryable: true }); return; }
      if (req.method === 'POST' && url.pathname === '/v1/auth/register') { finish(202, await auth.register(await bodyOf(req, config.maxBodyBytes))); return; }
      if (req.method === 'POST' && url.pathname === '/v1/auth/email/verify') { finish(200, { verified: auth.verify((await bodyOf(req, config.maxBodyBytes)).token) }); return; }
      if (req.method === 'POST' && url.pathname === '/v1/auth/password/reset/request') { finish(202, await auth.requestReset(await bodyOf(req, config.maxBodyBytes))); return; }
      if (req.method === 'POST' && url.pathname === '/v1/auth/password/reset/confirm') { finish(200, { completed: auth.confirmReset(await bodyOf(req, config.maxBodyBytes)) }); return; }
      if (req.method === 'POST' && url.pathname === '/v1/auth/login') { const result = auth.login(await bodyOf(req, config.maxBodyBytes)); if (!result) { finish(401, { error: 'invalid_credentials' }); return; } finish(200, result); return; }
      const raw = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1]; const actor = auth.authenticate(raw); actorId = actor?.userId ?? null;
      if (req.method === 'POST' && url.pathname === '/v1/auth/logout') { finish(actor && auth.logout(raw) ? 200 : 401, actor ? { revoked: true } : { error: 'unauthorized' }); return; }
      if (url.pathname.startsWith('/v1/sync')) { if (!actor) { finish(401, { error: 'unauthorized' }); return; } const prefix = '/v1/sync/watch-events/'; if (req.method === 'GET' && url.pathname === '/v1/sync') { const result = sync.list(actor.userId, url.searchParams.get('cursor'), Number(url.searchParams.get('limit') || 50), req.headers['accept-version'] || '1'); finish(result.error ? result.error === 'unsupported_version' ? 406 : 400 : 200, result.error ? { error: result.error } : result); return; } if (url.pathname.startsWith(prefix)) { const eventId = url.pathname.slice(prefix.length); const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])); const result = req.method === 'PUT' ? sync.write(actor.userId, eventId, await bodyOf(req, config.maxBodyBytes), headers) : req.method === 'DELETE' ? sync.remove(actor.userId, eventId, headers) : { status: 405, body: { error: 'method_not_allowed' } }; finish(result.status, result.body); return; } }
      if (url.pathname.startsWith('/v1/tmdb/')) { if (req.method !== 'GET') { finish(405, { error: 'method_not_allowed' }); return; } const clientKey = req.socket.remoteAddress || 'unknown'; const retryHeaders = (result) => result.retryAfterMs == null ? {} : { 'retry-after': String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))) }; if (url.pathname.startsWith('/v1/tmdb/images/')) { const [, , , , size, ...parts] = url.pathname.split('/'); const result = await tmdb.image({ size, path: '/' + parts.join('/'), clientKey }); if (Buffer.isBuffer(result.body)) { status = result.status; res.writeHead(result.status, { 'content-type': result.contentType, 'cache-control': 'public, max-age=60', 'x-request-id': requestId }); res.end(result.body); } else finish(result.status, result.body, retryHeaders(result)); return; } const resource = url.pathname.slice('/v1/tmdb/'.length); if ([...url.searchParams.keys()].length !== new Set(url.searchParams.keys()).size) { finish(400, { error: 'invalid_tmdb_parameter' }); return; } const result = await tmdb.api({ resource, query: Object.fromEntries(url.searchParams), clientKey }); finish(result.status, result.body, retryHeaders(result)); return; }
      finish(404, { error: 'not_found' });
    } catch (error) { log('error', 'request_failed', { request_id: requestId, method: req.method, path: pathname, status: error.status ?? 500, error }); finish(error.status ?? 500, { error: error.status === 413 ? 'body_too_large' : error.status === 400 ? 'invalid_request' : 'internal_error' }); } finally {
      // 访问日志只记 pathname：查询串里可能有 TMDB 检索词或凭据，一律不上日志
      log('info', 'request', { request_id: requestId, method: req.method, path: pathname, status, duration_ms: Date.now() - startedAt, user_id: actorId });
    }
  }
  return { handler, db, auth, sync, tmdb, emailAdapter, config };
}
