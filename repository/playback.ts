/**
 * Repository · playback（播放状态与历史）
 *
 * 依据：docs/adr/ADR-0004
 *  - playback_state = **当前状态**，每个视频文件一行，反复 upsert
 *  - play_history   = **事件流**，append-only，绝不 upsert
 *  - 两者都绑定 **media_file（视频文件）**，不是 work，也不是图片 asset
 *  - 第一阶段不做跨版本进度继承：4K 换 1080p = 另一行
 */

import type { Db } from './db.ts';
import { b, now, tx } from './db.ts';
import type { PlayHistoryRow, PlaybackStateRow } from './types.ts';

export interface PlaybackStateInput {
  media_file_id: number;
  work_id: number;
  episode_id?: number | null;
  position_sec?: number;
  duration_sec?: number | null;
  completed?: boolean;
  player?: string | null;
  confidence?: PlaybackStateRow['confidence'];
  last_played_at?: number | null;
}

/**
 * 写入 / 更新当前进度（每文件一行）。
 * ★ 主键是 media_file_id —— 换文件就是另一行，进度不继承。
 */
export function upsertState(db: Db, input: PlaybackStateInput): void {
  db.prepare(
    `INSERT INTO playback_state
       (media_file_id, work_id, episode_id, position_sec, duration_sec,
        completed, play_count, last_played_at, player, confidence, updated_at)
     VALUES
       (@media_file_id, @work_id, @episode_id, @position_sec, @duration_sec,
        @completed, 0, @last_played_at, @player, @confidence, @updated_at)
     ON CONFLICT(media_file_id) DO UPDATE SET
       position_sec   = excluded.position_sec,
       duration_sec   = COALESCE(excluded.duration_sec, playback_state.duration_sec),
       completed      = excluded.completed,
       player         = excluded.player,
       confidence     = excluded.confidence,
       last_played_at = COALESCE(excluded.last_played_at, playback_state.last_played_at),
       updated_at     = excluded.updated_at`,
  ).run({
    media_file_id: input.media_file_id,
    work_id: input.work_id,
    episode_id: input.episode_id ?? null,
    position_sec: input.position_sec ?? 0,
    duration_sec: input.duration_sec ?? null,
    completed: b(input.completed ?? false) ?? 0,
    last_played_at: input.last_played_at ?? now(),
    player: input.player ?? null,
    confidence: input.confidence ?? 'estimated',
    updated_at: now(),
  });
}

export function getState(db: Db, mediaFileId: number): PlaybackStateRow | null {
  return (
    (db
      .prepare('SELECT * FROM playback_state WHERE media_file_id = ?')
      .get(mediaFileId) as unknown as PlaybackStateRow) ?? null
  );
}

export function listStatesByWork(db: Db, workId: number): PlaybackStateRow[] {
  return db
    .prepare(
      'SELECT * FROM playback_state WHERE work_id = ? ORDER BY last_played_at DESC',
    )
    .all(workId) as unknown as PlaybackStateRow[];
}

/** ★ 首页 / 频道「继续观看」Rail 的查询：未看完、按最近播放倒序 */
export function listContinueWatching(db: Db, limit = 20): PlaybackStateRow[] {
  return db
    .prepare(
      `SELECT * FROM playback_state
        WHERE completed = 0 AND position_sec > 0
        ORDER BY last_played_at DESC
        LIMIT ?`,
    )
    .all(limit) as unknown as PlaybackStateRow[];
}

/**
 * ★ 首页「最近观看」Rail 的查询：**按作品聚合**的最近播放时间，倒序。
 *
 * ★★ 数据源纪律（HY4 第 23 轮 `GAP-2b` 明令，⛔ 不可协商）：
 *   · 排序键 = **既有真实列** `playback_state.last_played_at`（由 `upsertState()` 写入 `now()`）；
 *   · ⛔ **不编造** `last_played_at` —— 空库就返回空数组，`caller` 不得补默认值；
 *   · ⛔ **不新增**数据库字段（`migrations/` 仍 7 个）；
 *   · ⛔ **非**人工维护的假排序 —— 顺序 100% 来自 SQL `ORDER BY`。
 *
 * ★ 与 `listContinueWatching()` 的差别：那条只取 **未完成**（`completed = 0 AND position_sec > 0`）；
 *   本条**不论完成与否**，只看"最近播过"（ADR-0004：`playback_state` 每个 `media_file` 一行）。
 * ★ 同一作品多版本 ⇒ `GROUP BY work_id` + `MAX(last_played_at)` 去重（⛔ 不跨版本合并进度）。
 */
export function listRecentlyPlayedWorks(
  db: Db,
  limit = 20,
): { work_id: number; last_played_at: number }[] {
  return db
    .prepare(
      `SELECT work_id, MAX(last_played_at) AS last_played_at
         FROM playback_state
        WHERE work_id IS NOT NULL AND last_played_at IS NOT NULL
        GROUP BY work_id
        ORDER BY last_played_at DESC
        LIMIT ?`,
    )
    .all(limit) as unknown as { work_id: number; last_played_at: number }[];
}

/** 一部作品的进度概览：跨版本取"最近播的那条"（不做按比例合并，见 ADR-0004） */
export function latestStateForWork(db: Db, workId: number): PlaybackStateRow | null {
  const rows = listStatesByWork(db, workId);
  return rows.length > 0 ? (rows[0] as unknown as PlaybackStateRow) : null;
}

export function bumpPlayCount(db: Db, mediaFileId: number): boolean {
  return (
    db
      .prepare(
        'UPDATE playback_state SET play_count = play_count + 1, updated_at = ? WHERE media_file_id = ?',
      )
      .run(now(), mediaFileId).changes > 0
  );
}

export function deleteState(db: Db, mediaFileId: number): boolean {
  return (
    db.prepare('DELETE FROM playback_state WHERE media_file_id = ?').run(mediaFileId).changes > 0
  );
}

// ------------------------------------------------------------- 观看事件流

export interface PlayHistoryInput {
  media_file_id?: number | null;
  work_id: number;
  episode_id?: number | null;
  started_at: number;
  ended_at?: number | null;
  position_from?: number;
  position_to?: number | null;
  duration_sec?: number | null;
  player?: string | null;
  completed?: boolean;
}

/** append-only。历史不允许被覆盖 —— 这是它能被统计的前提。 */
export function appendHistory(db: Db, input: PlayHistoryInput): number {
  const result = db
    .prepare(
      `INSERT INTO play_history
         (media_file_id, work_id, episode_id, started_at, ended_at,
          position_from, position_to, duration_sec, player, completed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.media_file_id ?? null,
      input.work_id,
      input.episode_id ?? null,
      input.started_at,
      input.ended_at ?? null,
      input.position_from ?? 0,
      input.position_to ?? null,
      input.duration_sec ?? null,
      input.player ?? null,
      b(input.completed ?? false) ?? 0,
      now(),
    );
  return Number(result.lastInsertRowid);
}

export function listHistory(
  db: Db,
  opts: { workId?: number; limit?: number } = {},
): PlayHistoryRow[] {
  const limit = opts.limit ?? 100;
  if (opts.workId !== undefined) {
    return db
      .prepare(
        'SELECT * FROM play_history WHERE work_id = ? ORDER BY started_at DESC LIMIT ?',
      )
      .all(opts.workId, limit) as unknown as PlayHistoryRow[];
  }
  return db
    .prepare('SELECT * FROM play_history ORDER BY started_at DESC LIMIT ?')
    .all(limit) as unknown as PlayHistoryRow[];
}

/**
 * 一次完整播放：进度 upsert + 历史 append，同事务。
 * 要么都写下，要么都不写 —— 不会出现"有进度没历史"。
 */
export function recordPlaySession(
  db: Db,
  state: PlaybackStateInput,
  history: PlayHistoryInput,
): void {
  tx(db, () => {
    upsertState(db, state);
    appendHistory(db, history);
    bumpPlayCount(db, state.media_file_id);
  });
}
