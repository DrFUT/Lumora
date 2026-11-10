import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { id, now, requestHash } from './security.mjs';
import { watermarkOf } from './retention.mjs';
const DTO_VERSION = '1';
const allowedEvents = new Set(['started', 'progress', 'completed']);
export function createSync(db, { clock = now, cursorKey } = {}) {
  /**
   * 游标签名密钥。
   * 未注入时退化为「本进程随机」——重启后所有旧游标立即失效（客户端被迫全量重放）。
   * production 由 config.mjs 强制要求从环境注入；注入的是 sha256(secret) 的 32 字节派生物。
   */
  const key = Buffer.isBuffer(cursorKey) && cursorKey.length >= 32 ? cursorKey : randomBytes(32);
  const encodeCursor = (userId, sequence) => { const payload = Buffer.from(JSON.stringify({ v: DTO_VERSION, u: userId, s: sequence })).toString('base64url'); return `${payload}.${createHmac('sha256', key).update(payload).digest('base64url')}`; };
  function decodeCursor(raw, userId) { try { const [payload, signature, extra] = raw.split('.'); if (!payload || !signature || extra) return null; const expected = createHmac('sha256', key).update(payload).digest(); const actual = Buffer.from(signature, 'base64url'); if (actual.length !== expected.length || !timingSafeEqual(expected, actual)) return null; const value = JSON.parse(Buffer.from(payload, 'base64url').toString()); return value.v === DTO_VERSION && value.u === userId && Number.isSafeInteger(value.s) && value.s >= 0 ? value.s : null; } catch { return null; } }
  function dto(row) { return { id: row.id, work_ref: row.work_ref, episode_ref: row.episode_ref, event_type: row.event_type, position_sec: row.position_sec, completed: Boolean(row.completed), occurred_at: row.occurred_at, device_id: row.device_id, revision: row.revision, deleted_at: row.deleted_at, dto_version: DTO_VERSION }; }
  function list(userId, cursor, limit = 50, requestedVersion = DTO_VERSION) {
    if (requestedVersion !== DTO_VERSION) return { error: 'unsupported_version' };
    if (limit < 1 || limit > 100) return { error: 'invalid_limit' }; const start = cursor ? decodeCursor(cursor, userId) : 0; if (cursor && start == null) return { error: 'cursor_expired' };
    // 游标落在已被剪枝的区间内：必须显式失败，让客户端做全量重放；静默续传会丢变更
    if (start > 0 && start < watermarkOf(db, userId)) return { error: 'cursor_expired' };
    const rows = db.prepare('SELECT * FROM sync_changes WHERE user_id=? AND sequence>? ORDER BY sequence LIMIT ?').all(userId, start, limit); const changes = rows.map((row) => ({ entity: 'watch_event', ...dto(JSON.parse(row.payload_json)), deleted_at: row.deleted_at })); const last = rows.at(-1)?.sequence ?? start;
    const hasMore = rows.length === limit;
    /**
     * 分页契约（DTO v1 的向后兼容增补，不改变既有字段语义）：
     * - next_cursor：**保持不变**——本页取满才有值，末页为 null（老客户端行为不受影响）
     * - end_cursor ：**恒定下发**——本页消费到哪个 sequence。这是修复 G-1 的关键：
     *   末页 next_cursor 为 null 时客户端拿不到可用游标，只能反复全量；
     *   有了 end_cursor，全量重放结束后可立刻转入增量。
     * - has_more   ：显式布尔，免去客户端用「本页条数 == 请求 limit」反推
     * - snapshot_through：仅在「全量重放第一页」（无 cursor）出现，给出本次快照的提交边界；
     *   客户端翻到 end_cursor >= snapshot_through 即认为快照完整（响应 G-2 的可见性需求）
     */
    const endCursor = encodeCursor(userId, last);
    const snapshotThrough = start === 0 ? (db.prepare('SELECT COALESCE(MAX(sequence),0) AS s FROM sync_changes WHERE user_id=?').get(userId)?.s ?? 0) : null;
    return { dto_version: DTO_VERSION, items: changes, next_cursor: hasMore ? endCursor : null, end_cursor: endCursor, has_more: hasMore, snapshot_through: snapshotThrough };
  }
  function write(userId, eventId, body, headers) {
    if (!eventId || !/^[A-Za-z0-9_-]{8,100}$/.test(eventId) || !body || typeof body !== 'object') return { status: 400, body: { error: 'validation_error' } };
    if (Object.keys(body).some((key) => !['work_ref','episode_ref','event_type','position_sec','completed','occurred_at','device_id','base_revision'].includes(key))) return { status: 400, body: { error: 'validation_error' } };
    const key = headers['idempotency-key']; if (!key || !/^[A-Za-z0-9._:-]{8,100}$/.test(key)) return { status: 400, body: { error: 'idempotency_key_required' } };
    const hash = requestHash({ event_id: eventId, if_match: headers['if-match'] ?? null, body }); const previous = db.prepare('SELECT request_hash,response_json FROM idempotency_keys WHERE user_id=? AND key=?').get(userId, key); if (previous) return previous.request_hash === hash ? { status: 200, body: JSON.parse(previous.response_json), idempotent: true } : { status: 409, body: { error: 'idempotency_key_reused' } };
    if (typeof body.work_ref !== 'string' || body.work_ref.length < 1 || body.work_ref.length > 300 || !allowedEvents.has(body.event_type) || !Number.isFinite(body.occurred_at) || body.occurred_at < 0 || body.occurred_at > clock() + 86400000 || (body.position_sec != null && (!Number.isFinite(body.position_sec) || body.position_sec < 0)) || (body.episode_ref != null && (typeof body.episode_ref !== 'string' || body.episode_ref.length > 300))) return { status: 400, body: { error: 'validation_error' } };
    const current = db.prepare('SELECT * FROM watch_events WHERE user_id=? AND id=?').get(userId, eventId); const supplied = headers['if-match'] ?? body.base_revision;
    if (headers['if-match'] != null && body.base_revision != null && String(headers['if-match']) !== String(body.base_revision)) return { status: 400, body: { error: 'revision_precondition_mismatch' } };
    if (current && (supplied == null || String(supplied) !== String(current.revision))) return { status: 409, body: { error: 'revision_conflict', current_revision: current.revision, item: dto(current) } };
    const revision = current ? current.revision + 1 : 1; const at = clock(); const row = { id: eventId, work_ref: body.work_ref, episode_ref: body.episode_ref ?? null, event_type: body.event_type, position_sec: body.position_sec ?? null, completed: body.completed === true || body.event_type === 'completed' ? 1 : 0, occurred_at: body.occurred_at, device_id: typeof body.device_id === 'string' ? body.device_id.slice(0, 100) : null, revision, deleted_at: null, updated_at: at };
    const response = dto(row);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('INSERT INTO watch_events (id,user_id,work_ref,episode_ref,event_type,position_sec,completed,occurred_at,device_id,revision,deleted_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET work_ref=excluded.work_ref,episode_ref=excluded.episode_ref,event_type=excluded.event_type,position_sec=excluded.position_sec,completed=excluded.completed,occurred_at=excluded.occurred_at,device_id=excluded.device_id,revision=excluded.revision,deleted_at=NULL,updated_at=excluded.updated_at').run(row.id,userId,row.work_ref,row.episode_ref,row.event_type,row.position_sec,row.completed,row.occurred_at,row.device_id,row.revision,null,row.updated_at);
      db.prepare('INSERT INTO sync_changes (user_id,entity_id,revision,payload_json,deleted_at,created_at) VALUES (?,?,?,?,?,?)').run(userId,eventId,revision,JSON.stringify(row),null,at);
      db.prepare('INSERT INTO idempotency_keys (user_id,key,request_hash,response_json,created_at) VALUES (?,?,?,?,?)').run(userId,key,hash,JSON.stringify(response),at);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    return { status: current ? 200 : 201, body: response };
  }
  function remove(userId, eventId, headers) {
    const key = headers['idempotency-key']; if (!key || !/^[A-Za-z0-9._:-]{8,100}$/.test(key)) return { status: 400, body: { error: 'idempotency_key_required' } };
    const fingerprint = requestHash({ delete: eventId, if_match: headers['if-match'] ?? null }); const replay = db.prepare('SELECT request_hash,response_json FROM idempotency_keys WHERE user_id=? AND key=?').get(userId,key); if (replay) return replay.request_hash === fingerprint ? { status: 200, body: JSON.parse(replay.response_json), idempotent: true } : { status: 409, body: { error: 'idempotency_key_reused' } };
    const current = db.prepare('SELECT * FROM watch_events WHERE user_id=? AND id=?').get(userId, eventId); if (!current) return { status: 404, body: { error: 'not_found' } }; if (current.deleted_at) return { status: 200, body: dto(current), idempotent: true }; if (headers['if-match'] == null || String(headers['if-match']) !== String(current.revision)) return { status: 409, body: { error: 'revision_conflict', current_revision: current.revision } }; const at = clock(), revision = current.revision + 1; const row = { ...current, revision, deleted_at: at }; db.exec('BEGIN IMMEDIATE'); try { db.prepare('UPDATE watch_events SET revision=?,deleted_at=?,updated_at=? WHERE user_id=? AND id=?').run(revision,at,at,userId,eventId); db.prepare('INSERT INTO sync_changes (user_id,entity_id,revision,payload_json,deleted_at,created_at) VALUES (?,?,?,?,?,?)').run(userId,eventId,revision,JSON.stringify(row),at,at); db.prepare('INSERT INTO idempotency_keys (user_id,key,request_hash,response_json,created_at) VALUES (?,?,?,?,?)').run(userId,key,fingerprint,JSON.stringify(dto(row)),at); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; } return { status: 200, body: dto(row) };
  }
  return { list, write, remove };
}
