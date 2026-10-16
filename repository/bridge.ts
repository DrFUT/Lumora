/**
 * Repository · bridge（`S-4-A` · 媒体入口第一批）
 *
 * ★ 职责：为 `media_file → work` **基础实体桥接**提供**读 / 写原语**。
 *
 * ★★ 分层位置：`service/media_bridge.ts`（converter 本体）→ **本文件**（SQL）→ 表。
 *     本文件**只管 SQL 与事务**，不含任何业务规则（分组、解析、提名策略都在 service 层）。
 *
 * ★★★ `S-4-A` 硬边界（授权 §19 / §20，⛔ 越界即违规）：
 *   - ✅ 写：`work`（INSERT）＋ `media_file.work_id` ／ `media_file.is_primary`（UPDATE）
 *   - ⛔ **不写 `primary_locked`** —— 那是「用户手选」语义（`media_file.ts:170-181`），
 *        自动桥接触发它 ⇒ 后续扫描永远无法重提名（`D-S4A-4`）
 *   - ⛔ 不写 `work_metadata` / `work_asset` / `asset` / `genre` / `credit`
 *   - ⛔ 不写 `media_file` 的 `match_state` / `match_locked` / `match_note`
 *        （只能经 `repository/match.ts` 写，见 `media_file.ts:70-72`；`P-1` 亦不开 matcher）
 *   - ⛔ 不涉及 `episode` / `season`（剧集集数归 matcher 阶段）
 *
 * ★ 与 `repository/match.ts` 的关系：**零交集**。本文件是「无 matcher 时的最小桥接」，
 *   命名一律用 `bridge*` / `link*` / `nominate*`，⛔ 不得让人误读为 matcher 的一部分。
 */

import type { Db } from './db.ts';
import { now, tx } from './db.ts';
import type { MediaFileRow } from './types.ts';

/* ------------------------------------------------------------------ 读 */

export interface ListUnlinkedOptions {
  /** 限定某个媒体库；`null` / 不传 = 全库 */
  libraryId?: number | null;
  /** 处理条数上限；`null` / 不传 = 不限 */
  limit?: number;
}

/**
 * 取**尚未绑定作品**的候选文件。
 *
 * ★ 两个条件缺一不可：
 *   - `work_id IS NULL` —— 还没桥接过
 *   - `missing_since IS NULL` —— 已标缺失的文件不参与（缺片建作品是错的）
 *
 * @returns `MediaFileRow[]`，按 `id` 升序（**稳定顺序** ⇒ 幂等可复现）
 */
export function listUnlinkedFiles(db: Db, opts: ListUnlinkedOptions = {}): MediaFileRow[] {
  const where: string[] = ['work_id IS NULL', 'missing_since IS NULL'];
  const args: number[] = [];

  const libraryId = typeof opts.libraryId === 'number' ? opts.libraryId : null;
  if (libraryId !== null && libraryId > 0) {
    where.push('library_id = ?');
    args.push(libraryId);
  }
  const limit = typeof opts.limit === 'number' ? opts.limit : null;

  /* ★ 恒 ORDER BY id —— 顺序稳定 ⇒ 幂等可复现；`LIMIT` 必须有稳定顺序才有意义 */
  let sql = `SELECT * FROM media_file WHERE ${where.join(' AND ')} ORDER BY id`;
  if (limit !== null && limit > 0) {
    sql += ' LIMIT ?';
    args.push(limit);
  }
  return db.prepare(sql).all(...args) as unknown as MediaFileRow[];
}

/**
 * 已绑定作品的文件数（同 scope）。
 *
 * ★ 用途：`BridgeResult.skipped` —— 让「重跑桥接」给出**可解释**的统计
 *   （首跑 `skipped=0`；再跑 `scanned=0` 而 `skipped=N`，含义 = 全都已绑定）。
 */
export function countLinkedFiles(db: Db, opts: ListUnlinkedOptions = {}): number {
  const where: string[] = ['work_id IS NOT NULL', 'missing_since IS NULL'];
  const args: number[] = [];

  const libraryId = typeof opts.libraryId === 'number' ? opts.libraryId : null;
  if (libraryId !== null && libraryId > 0) {
    where.push('library_id = ?');
    args.push(libraryId);
  }
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM media_file WHERE ${where.join(' AND ')}`)
    .get(...args) as unknown as { n: number } | undefined;
  return row?.n ?? 0;
}

export interface BridgeWorkRef {
  id: number;
  title: string;
  year: number | null;
}

/**
 * 取既有作品的最小引用集。
 *
 * ★ 只取 `id/title/year` —— 分组键由 service 层用 `matchKey()` 计算，
 *   本文件**不认识**任何分组/归并概念（⛔ 不引入身份语义）。
 * ★ 排除软删除（`deleted_at IS NULL`）。
 */
export function listWorksForBridge(db: Db): BridgeWorkRef[] {
  return db
    .prepare('SELECT id, title, year FROM work WHERE deleted_at IS NULL ORDER BY id')
    .all() as unknown as BridgeWorkRef[];
}

/* ------------------------------------------------------------------ 写 */

/**
 * 把一条 `media_file` 绑到 `work`。
 *
 * ★ 只写 `work_id` ＋ `updated_at`；⛔ 不碰 `match_state` / `match_locked` / `match_note`。
 */
export function linkFileToWork(db: Db, mediaFileId: number, workId: number): boolean {
  return (
    db
      .prepare('UPDATE media_file SET work_id = ?, updated_at = ? WHERE id = ?')
      .run(workId, now(), mediaFileId).changes > 0
  );
}

/**
 * ★ `D-S4A-4` —— 提名默认播放版本（**自动**语义）。
 *
 * 与 `setPrimaryFile()`（`media_file.ts:174`）的**唯一且关键**区别：
 *   ⛔ **不写 `primary_locked`**（后者会置 `primary_locked = 1` = 「用户手选」语义）。
 *   自动桥接若置锁 ⇒ 后续扫描永远无法重提名，违背设计 §5.2。
 *
 * 效果：同作品下**恰好一个** `is_primary = 1`。
 * ★ 必要性：`service/rule_resolver.ts:270-276` 的 quality 过滤器要求 `mf.is_primary = 1`。
 *
 * ★ 事务边界：`tx()` 有嵌套保护（`db.ts:122`），调用方整体包事务时本函数**不会**重复 BEGIN。
 */
export function nominatePrimaryForWork(db: Db, workId: number, mediaFileId: number): void {
  const ts = now();
  tx(db, () => {
    db
      .prepare('UPDATE media_file SET is_primary = 0, updated_at = ? WHERE work_id = ? AND id <> ?')
      .run(ts, workId, mediaFileId);
    db
      .prepare('UPDATE media_file SET is_primary = 1, updated_at = ? WHERE id = ?')
      .run(ts, mediaFileId);
  });
}
