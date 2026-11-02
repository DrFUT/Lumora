import { now } from './security.mjs';

/**
 * 数据保留策略（默认值，单位毫秒）。
 *
 * 取舍说明：
 *  - sessions / email_actions / idempotency_keys 都是「过期即无用」的短命数据，按过期时间清理最直接。
 *  - sync_changes 是同步 feed 的真相源，**不能盲删**。策略是「每个实体只保留最新一条变更」：
 *    客户端做全量重放（cursor=0）时读到的是各实体的最终状态，语义仍然正确。
 *    被删掉的最大 sequence 写入 sync_watermarks，旧游标因此会显式失效（cursor_expired）而不是静默丢数据。
 *  - idempotency_keys 过期后，重放同一 Idempotency-Key 会重新执行。由于写入带 If-Match 版本前置条件，
 *    重复执行会得到 409 而不是产生重复数据，因此这个窗口是可接受的。
 */
export const RETENTION_DEFAULTS = Object.freeze({
  sessionsMs: 30 * 86400000,
  emailActionsMs: 7 * 86400000,
  syncChangesMs: 30 * 86400000,
  idempotencyKeysMs: 7 * 86400000,
});

/**
 * 执行一次清理。全部在一个事务里，任一步失败整体回滚。
 * @returns {{at:number, sessions:number, email_actions:number, sync_changes:number, idempotency_keys:number, watermarks:number}}
 */
export function pruneDatabase(db, options = {}) {
  const policy = { ...RETENTION_DEFAULTS, ...options };
  const at = options.clock ? options.clock() : now();
  const result = { at, sessions: 0, email_actions: 0, sync_changes: 0, idempotency_keys: 0, watermarks: 0 };

  db.exec('BEGIN IMMEDIATE');
  try {
    result.sessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(at - policy.sessionsMs).changes;
    result.email_actions = db.prepare('DELETE FROM email_actions WHERE expires_at <= ?').run(at - policy.emailActionsMs).changes;
    result.idempotency_keys = db.prepare('DELETE FROM idempotency_keys WHERE created_at <= ?').run(at - policy.idempotencyKeysMs).changes;

    const cutoff = at - policy.syncChangesMs;
    // 「非本实体最新」且已超过保留期的变更才可删
    const stale = `created_at <= ?
      AND sequence < (SELECT MAX(t.sequence) FROM sync_changes t WHERE t.user_id = sync_changes.user_id AND t.entity_id = sync_changes.entity_id)`;
    // 先算出各用户将被删掉的最大 sequence，删除后就取不到了
    const plan = db.prepare(`SELECT user_id, MAX(sequence) AS high FROM sync_changes WHERE ${stale} GROUP BY user_id`).all(cutoff);
    result.sync_changes = db.prepare(`DELETE FROM sync_changes WHERE ${stale}`).run(cutoff).changes;
    if (plan.length) {
      const upsert = db.prepare(
        `INSERT INTO sync_watermarks (user_id, pruned_through, updated_at) VALUES (?,?,?)
         ON CONFLICT(user_id) DO UPDATE SET pruned_through = MAX(sync_watermarks.pruned_through, excluded.pruned_through), updated_at = excluded.updated_at`,
      );
      for (const row of plan) { upsert.run(row.user_id, row.high, at); result.watermarks += 1; }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return result;
}

/** 读取某用户的剪枝水位线（未剪枝过则为 0）。 */
export function watermarkOf(db, userId) {
  return db.prepare('SELECT pruned_through FROM sync_watermarks WHERE user_id = ?').get(userId)?.pruned_through ?? 0;
}
