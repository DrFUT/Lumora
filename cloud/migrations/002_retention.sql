-- 002: 保留策略支撑表
-- 剪枝水位线：记录每个用户已被清理掉的最大 sequence。
-- 作用：客户端若持有一个已被剪枝的旧游标，必须显式收到 cursor_expired（走全量重放），
--       而不是静默拿到一个不完整的分页结果。
CREATE TABLE IF NOT EXISTS sync_watermarks (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pruned_through INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
