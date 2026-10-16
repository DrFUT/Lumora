/**
 * Repository · dir_cache（S6-2：WebDAV 目录缓存层）
 *
 * ★★ 本文件的红线（设计 §4.7）：
 *   缓存**只用于加速枚举**，绝不用于判定文件是否存在。
 *   缓存 miss 只能导致"多请求一次"，**绝不能**导致"误判文件丢失"。
 *
 * ★ Scanner 不感知本层（用户 2026-09-26 明确）：
 *   `scanner/` 目录**不得** import 本文件。缓存的读取与写入由 Service 层在
 *   调用 `runScan()` 前后完成，Scanner 看到的仍然是普通的 `RawEntry[]`。
 *   S6-4 才会做这个接线 —— 接线时也必须保持"Scanner 不知道 dir_cache 存在"。
 *
 * 三层缓存中的位置：**L1**（L0 = source.fingerprint，L2 = 0002 的 decideChange）。
 *
 * 对应：docs/WEBDAV_PROVIDER_DESIGN.md §4（缓存策略）/ §7（0004_webdav.sql）
 * 裁决：Q-aa（trustDirEtag 默认关）/ Q-ac（落库）/ Q-ad（过期机制，默认不过期）
 *
 * ★ 本文件的定位（2026-09-26 扩）：**WebDAV / 扫描运行时状态的集中地**。
 *   除了 L1 目录缓存，还放着同源的 source 扩展列读写：
 *     L0 指纹（fingerprint）· L1 短路开关（trust_dir_etag）· **Range 能力展示（0005）**
 *   —— 它们都是"扫描过程中观测到的、属于 source 的运行时状态"，不放 source.config。
 */

import type { Db } from './db.ts';
import { j, now, pj } from './db.ts';
import type { DirReplayEntry, RangeCapability } from './types.ts';

/**
 * ★★ `subtree_json` 单行上限（**ADR-0022**）
 *
 * 超过这个字节数 → `subtree_json` **写 NULL**，该目录**自动退化为每次重新枚举**。
 *
 * ★★ 为什么是"退化"而不是"截断"（ADR-0022 §3）：
 *   截断会让回放结果**缺文件** → 违反红线「缓存 miss 只能导致多请求一次，
 *   绝不能导致误判文件丢失」。**正确性优先于速度。**
 *
 * ★ 必须是**代码里的具名常量**，不是注释里的建议值 —— 否则会被随手绕过。
 *
 * 256 KB ≈ 1700 个条目。超过这个规模的目录本来就不该短路
 * （文件多、etag 更容易变，短路收益低而风险高）。
 */
export const SUBTREE_JSON_MAX_BYTES = 256 * 1024;

// ------------------------------------------------------------------ 类型

/** 缓存行（与 `dir_cache` 表一一对应） */
export interface DirCacheRow {
  id: number;
  source_id: number;
  /** 相对库根，'' = 库根 */
  rel_path: string;
  parent_path: string | null;
  depth: number;
  etag: string | null;
  last_modified: number | null;
  child_count: number;
  video_count: number;
  size_sum: number | null;
  /** 短路回放数据（JSON 数组），见 `DirCacheEntry`。★ 超限时为 NULL（ADR-0022） */
  subtree_json: string | null;
  scanned_at: number;
  /**
   * ★ 最近一次**复用**缓存的时间（0006 / Q-ao）。NULL = 从没被复用过。
   * ⚠️ 与 `scanned_at`（最后一次**真正下钻**）**互斥**，不可混用。
   */
  cache_hit_at: number | null;
  /** 0 = 永不过期（默认） */
  expires_at: number;
  created_at: number;
  updated_at: number;
}

/**
 * 子树里的一条（短路回放用）。
 *
 * ★ 类型定义已上提到 `repository/types.ts` 的 `DirReplayEntry`（S6-4）——
 *   因为 `scanner/provider.ts` 的回调也要用它，而 repository **不得**反向依赖 scanner。
 *   这里是别名，保持本文件既有调用方不变。
 */
export type DirCacheEntry = DirReplayEntry;

/** 写入一行缓存所需的输入 */
export interface DirCacheInput {
  sourceId: number;
  relPath: string;
  parentPath?: string | null;
  depth?: number;
  etag?: string | null;
  lastModified?: number | null;
  childCount?: number;
  videoCount?: number;
  sizeSum?: number | null;
  subtree?: DirCacheEntry[] | null;
  /** 缺省 = 现在 */
  scannedAt?: number;
  /** 缺省 = 0（永不过期，Q-ad） */
  expiresAt?: number;
}

// ------------------------------------------------------ 路径归一（★ 关键）

/**
 * 目录键归一。
 *
 * ★★ 库根统一记作 **`''`（空串）** —— 与 `0004_webdav.sql` 的约定一致。
 *
 * ⚠️ `scanner/pipeline.ts` 的 `dirOf()` 用 `'.'` 表示根 —— **两者不一致**。
 *    S6-4 接线时必须走本函数，**禁止**把 `dirOf()` 的结果直接写进 `dir_cache`，
 *    否则同一个目录会产生 `''` 与 `'.'` 两行缓存，短路永远命中不了。
 */
export function dirKey(relPath: string): string {
  const t = relPath.replace(/^\/+|\/+$/g, ''); // 去首尾斜杠
  return t === '.' ? '' : t;
}

/** 父目录键。库根的父 = `null` */
export function parentKeyOf(relPath: string): string | null {
  const k = dirKey(relPath);
  if (k === '') return null;
  const i = k.lastIndexOf('/');
  return i < 0 ? '' : k.slice(0, i);
}

// ------------------------------------------------------ 过期（★ Q-ad 纯函数）

/**
 * 缓存是否已过期。
 *
 * ★ **默认不过期**：`expires_at === 0` 表示永不过期（Q-ad）。
 *   115 / OpenList 这类个人库更关心**减少扫描压力**；
 *   正确性由 L1 的短路条件（etag / lastmodified 是否变化）保证，**不靠时间**。
 */
export function isExpired(row: Pick<DirCacheRow, 'expires_at'>, atSec = now()): boolean {
  return row.expires_at !== 0 && row.expires_at < atSec;
}

/**
 * 由 TTL 算出 `expires_at`。
 *
 * @param ttlHours 0 或 null = 永不过期（返回 0）
 */
export function computeExpiresAt(scannedAt: number, ttlHours: number | null | undefined): number {
  if (!ttlHours || ttlHours <= 0) return 0;
  return scannedAt + Math.round(ttlHours * 3600);
}

// ------------------------------------------------------------------ 读写

/** 读一行。不存在返回 null */
export function getDirCache(db: Db, sourceId: number, relPath: string): DirCacheRow | null {
  const row = db
    .prepare('SELECT * FROM dir_cache WHERE source_id = ? AND rel_path = ?')
    .get(sourceId, dirKey(relPath)) as unknown as DirCacheRow | undefined;
  return row ?? null;
}

/**
 * 写入（存在则更新）一行缓存。
 *
 * ★ 用 `(source_id, rel_path)` 的唯一索引做 upsert —— 重复扫描不产生重复行。
 *
 * ★★ 超限行为（**ADR-0022**）：`subtree` 序列化后超过 `SUBTREE_JSON_MAX_BYTES`
 *    → `subtree_json` **写 NULL**（摘要照写）→ 该目录后续**不短路**，退化为重新枚举。
 *    ⚠️ **绝不截断** —— 截断会让回放缺文件 = 静默漏数据。
 */
export function upsertDirCache(db: Db, input: DirCacheInput): void {
  const ts = now();
  const rel = dirKey(input.relPath);
  const scannedAt = input.scannedAt ?? ts;

  db.prepare(
    `INSERT INTO dir_cache
       (source_id, rel_path, parent_path, depth, etag, last_modified,
        child_count, video_count, size_sum, subtree_json, scanned_at, expires_at,
        created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (source_id, rel_path) DO UPDATE SET
       parent_path   = excluded.parent_path,
       depth         = excluded.depth,
       etag          = excluded.etag,
       last_modified = excluded.last_modified,
       child_count   = excluded.child_count,
       video_count   = excluded.video_count,
       size_sum      = excluded.size_sum,
       subtree_json  = excluded.subtree_json,
       scanned_at    = excluded.scanned_at,
       expires_at    = excluded.expires_at,
       updated_at    = excluded.updated_at`,
  ).run(
    input.sourceId,
    rel,
    input.parentPath ?? parentKeyOf(rel),
    input.depth ?? (rel === '' ? 0 : rel.split('/').length),
    input.etag ?? null,
    input.lastModified ?? null,
    input.childCount ?? 0,
    input.videoCount ?? 0,
    input.sizeSum ?? null,
    input.subtree ? subtreeJsonOf(input.subtree) : null,
    scannedAt,
    input.expiresAt ?? 0,
    ts,
    ts,
  );
}

/**
 * ★ 序列化子树（ADR-0022 的闸门就在这里）。
 *
 * @returns JSON 字符串；**超限时返回 `null`**（不是截断后的字符串）
 */
function subtreeJsonOf(entries: DirCacheEntry[]): string | null {
  if (entries.length === 0) return null;
  const json = j(entries);
  if (json === null) return null;
  // ★ 按 **UTF-8 字节数**算，不是字符数（中文路径下两者差 3 倍）
  if (new TextEncoder().encode(json).length > SUBTREE_JSON_MAX_BYTES) return null;
  return json;
}

/** 树的回放数据。没有返回空数组（★ 不是 null —— 调用方不必判空） */
export function readSubtree(db: Db, sourceId: number, relPath: string): DirCacheEntry[] {
  const row = getDirCache(db, sourceId, relPath);
  if (!row?.subtree_json) return [];
  return pj<DirCacheEntry[]>(row.subtree_json) ?? [];
}

/**
 * ★ 记一次**缓存命中**（Q-ao / 0006）。
 *
 * ★★ **只更新 `cache_hit_at`，绝不碰 `scanned_at`** ——
 *   缓存命中 ≠ 实际扫描。混用会让一个三年没真正验证过的目录看起来像"刚扫过"。
 *
 * 与 `scanned_at` 的分工：
 *   - `scanned_at`   = 最后一次**真正下钻**（由 `upsertDirCache` 更新）
 *   - `cache_hit_at` = 最后一次**复用**（本函数更新）
 *   一次扫描中一个目录只会命中其中一个。
 */
export function touchCacheHit(db: Db, sourceId: number, relPath: string): void {
  db.prepare(
    'UPDATE dir_cache SET cache_hit_at = ?, updated_at = ? WHERE source_id = ? AND rel_path = ?',
  ).run(now(), now(), sourceId, dirKey(relPath));
}

/** 某源的全部缓存行（按路径排序，便于人工核对） */
export function listDirCache(db: Db, sourceId: number): DirCacheRow[] {
  return db
    .prepare('SELECT * FROM dir_cache WHERE source_id = ? ORDER BY rel_path')
    .all(sourceId) as unknown as DirCacheRow[];
}

export function countDirCache(db: Db, sourceId: number): number {
  const row = db
    .prepare('SELECT count(*) AS n FROM dir_cache WHERE source_id = ?')
    .get(sourceId) as unknown as { n: number };
  return row.n;
}

// ------------------------------------------------------------ 失效（★ Q-ad）

/**
 * 手动失效**单个目录**（不涉子树）。
 *
 * ★ 单条删除 —— 遵循 D-020 零删除精神：只删自己这一行，不级联、不模糊匹配。
 */
export function invalidateDir(db: Db, sourceId: number, relPath: string): boolean {
  const res = db
    .prepare('DELETE FROM dir_cache WHERE source_id = ? AND rel_path = ?')
    .run(sourceId, dirKey(relPath));
  return Number(res.changes) > 0;
}

/**
 * 手动失效**该目录及其整棵子树**（Q-ad 的 manual invalidate）。
 *
 * 命中规则：`rel_path = 目标` 或 `rel_path LIKE '目标/%'`。
 * ★ 目标是库根（''）时 = 清该源全部缓存（等价于 clearDirCache）。
 */
export function invalidateSubtree(db: Db, sourceId: number, relPath: string): number {
  const k = dirKey(relPath);
  const res = k === ''
    ? db.prepare('DELETE FROM dir_cache WHERE source_id = ?').run(sourceId)
    : db
        .prepare(
          `DELETE FROM dir_cache
            WHERE source_id = ? AND (rel_path = ? OR rel_path LIKE ?)`,
        )
        .run(sourceId, k, `${k}/%`);
  return Number(res.changes);
}

/** force rescan：清某源全部缓存。★ 这**不是**删除数据，只是放弃加速用的缓存 */
export function clearDirCache(db: Db, sourceId: number): number {
  const res = db.prepare('DELETE FROM dir_cache WHERE source_id = ?').run(sourceId);
  return Number(res.changes);
}

/** 清掉某源**已过期**的行。返回清除行数 */
export function purgeExpired(db: Db, sourceId: number, atSec = now()): number {
  const res = db
    .prepare('DELETE FROM dir_cache WHERE source_id = ? AND expires_at != 0 AND expires_at < ?')
    .run(sourceId, atSec);
  return Number(res.changes);
}

// ------------------------------------------------- L0 身份指纹（source 层）

/** 读指纹。NULL = 从未算过（首次扫描时写入） */
export function readFingerprint(db: Db, sourceId: number): string | null {
  const row = db
    .prepare('SELECT fingerprint FROM source WHERE id = ?')
    .get(sourceId) as unknown as { fingerprint: string | null } | undefined;
  return row?.fingerprint ?? null;
}

/** 写指纹 */
export function writeFingerprint(db: Db, sourceId: number, fingerprint: string): void {
  db.prepare('UPDATE source SET fingerprint = ?, updated_at = ? WHERE id = ?')
    .run(fingerprint, now(), sourceId);
}

/**
 * 比对指纹。
 *
 * - `'first'`   —— 库里还没有指纹（首次扫描）→ 写入并返回 first
 * - `'same'`    —— 一致 → 可以进 L1 目录缓存
 * - `'changed'` —— 不一致 → **调用方必须清该源全部 dir_cache 并强制全量**
 *
 * ★ 它**只**回答"是不是同一个源"，**不**回答"内容变没变"。
 *   别拿它当跳过依据。
 */
export function checkFingerprint(
  db: Db,
  sourceId: number,
  fingerprint: string,
): 'first' | 'same' | 'changed' {
  const cur = readFingerprint(db, sourceId);
  if (cur === null) {
    writeFingerprint(db, sourceId, fingerprint);
    return 'first';
  }
  return cur === fingerprint ? 'same' : 'changed';
}

// ------------------------------------------------- L1 短路开关（★ Q-aa）

/**
 * 是否信任该源的目录 etag。**默认 0（不信任）** —— Q-aa。
 *
 * 只有当用户在确认服务端可靠后手动开启，才会返回 true。
 */
export function trustDirEtag(db: Db, sourceId: number): boolean {
  const row = db
    .prepare('SELECT trust_dir_etag FROM source WHERE id = ?')
    .get(sourceId) as unknown as { trust_dir_etag: number } | undefined;
  return row?.trust_dir_etag === 1;
}

/** 开启 / 关闭短路。★ 这是一个需要用户显式操作的开关，不得由代码自动打开 */
export function setTrustDirEtag(db: Db, sourceId: number, on: boolean): void {
  db.prepare('UPDATE source SET trust_dir_etag = ?, updated_at = ? WHERE id = ?')
    .run(on ? 1 : 0, now(), sourceId);
}

// ------------------------------------- Range 能力状态（★ 0005 / Q-aj：仅展示）

/**
 * 读上次实测到的 Range 能力。**默认 `'unknown'`**（从未测过）。
 *
 * ★★ **这个值是给人看的，不是给逻辑用的。**
 *   判定档位必须走内存里**当轮实测**的结果（`StorageProvider.rangeCapability()`），
 *   绝不能读这一列来判 —— 服务端能力会变，陈旧值参与判定 = 静默错误：
 *     · 误判"不支持" → 永久退化 `metadata_only`
 *     · 误判"支持"   → 不支持的服务端把 GET 变成**整文件下载**
 *   每轮实测成本是 1 字节，正确性优先（与 Q-aa「默认 0」同款推理）。
 *
 * 展示时应连同 `readRangeCheckedAt()` 一起呈现："Range 支持：是（实测于 3 天前）"。
 */
export function readRangeCapability(db: Db, sourceId: number): RangeCapability {
  const row = db
    .prepare('SELECT range_capability FROM source WHERE id = ?')
    .get(sourceId) as unknown as { range_capability: RangeCapability } | undefined;
  return row?.range_capability ?? 'unknown';
}

/** 上次实测时间（Unix 秒）。NULL = 从未实测 */
export function readRangeCheckedAt(db: Db, sourceId: number): number | null {
  const row = db
    .prepare('SELECT range_checked_at FROM source WHERE id = ?')
    .get(sourceId) as unknown as { range_checked_at: number | null } | undefined;
  return row?.range_checked_at ?? null;
}

/**
 * 写回**本次实测**结论（供展示）。
 *
 * ★ 调用方 = **服务层**（★ Q-ak：`pipeline` **不**调，`detectRange()` 也不自己写库 ——
 *   Provider 是协议层，不碰数据库）。
 *
 * @param cap 本轮实测结果。`'unknown'` 也可以写（表示"这次没测出来"）
 */
export function writeRangeCapability(db: Db, sourceId: number, cap: RangeCapability): void {
  db.prepare('UPDATE source SET range_capability = ?, range_checked_at = ?, updated_at = ? WHERE id = ?')
    .run(cap, now(), now(), sourceId);
}
