/**
 * Repository · work（作品统一模型）
 *
 * 电影 / 剧集 / 纪录片 / 动漫 / 综艺 / 家庭影像 / 其他 共用一张表。
 *
 * ★ 不在这个表里：genres/countries/tags（→ work_metadata）、
 *   quality（→ media_file.version_label）、palette（→ asset）、
 *   favorite（→ user_list）、progress（→ playback_state）。
 */

import type { BindValue, Db } from './db.ts';
import { b, first, insertRow, now, updateRow } from './db.ts';
import type { WorkRow } from './types.ts';

export interface WorkInput {
  kind: WorkRow['kind'];
  title: string;
  original_title?: string | null;
  sort_title?: string | null;
  year?: number | null;
  release_date?: string | null;
  overview?: string | null;
  tagline?: string | null;
  runtime_min?: number | null;
  rating?: number | null;
  user_rating?: number | null;
  vote_count?: number | null;
  tmdb_id?: number | null;
  imdb_id?: string | null;
  douban_id?: string | null;
  tvdb_id?: number | null;
  poster_asset_id?: number | null;
  backdrop_asset_id?: number | null;
  logo_asset_id?: number | null;
  scrape_state?: WorkRow['scrape_state'];
  scraped_at?: number | null;
  locked_fields?: string | null;
  featured?: boolean;
  featured_order?: number | null;
  keywords?: string | null;
  trailer_path?: string | null;
}

const WORK_COLUMNS = [
  'kind', 'title', 'original_title', 'sort_title', 'year', 'release_date',
  'overview', 'tagline', 'runtime_min', 'rating', 'user_rating', 'vote_count',
  'tmdb_id', 'imdb_id', 'douban_id', 'tvdb_id',
  'poster_asset_id', 'backdrop_asset_id', 'logo_asset_id',
  'scrape_state', 'scraped_at', 'locked_fields',
  'featured', 'featured_order', 'keywords', 'trailer_path', 'deleted_at',
] as const;

export function insertWork(db: Db, input: WorkInput): number {
  const ts = now();
  return insertRow(db, 'work', {
    ...input,
    featured: b(input.featured ?? false) ?? 0,
    scrape_state: input.scrape_state ?? 'pending',
    created_at: ts,
    updated_at: ts,
  });
}

export function getWork(db: Db, id: number): WorkRow | null {
  return (db.prepare('SELECT * FROM work WHERE id = ?').get(id) as unknown as WorkRow) ?? null;
}

/**
 * ★★ 查「该 TMDB id 已被哪条 `work` 占用」（HY4 2026-10-10 第 19 轮裁定 §一）。
 *
 * ⛔ 为什么 **不** 过滤 `deleted_at`：
 *   唯一索引 `idx_work_tmdb` 建在 `work(tmdb_id) WHERE tmdb_id IS NOT NULL` 上，
 *   **软删除行同样受它约束** ⇒ 若这里只查未删除行，前置检查会**漏判**，
 *   写入时仍会撞 UNIQUE ⇒ 与「先确认是否被占用」的裁定要求相悖。
 *   ⇒ 口径必须与**约束本身**逐字一致（含软删除行）。
 *
 * @returns 占用者（含 `id` / `title`）；未占用 / id 非法 ⇒ `null`（⛔ 不抛）
 */
export function findWorkByTmdbId(db: Db, tmdbId: number | null | undefined): { id: number; title: string } | null {
  if (!Number.isInteger(tmdbId) || (tmdbId as number) <= 0) return null;
  const r = db
    .prepare('SELECT id, title FROM work WHERE tmdb_id = ?')
    .get(tmdbId as number) as unknown as { id: number; title: string } | undefined;
  return r ?? null;
}

export function updateWork(db: Db, id: number, patch: Partial<WorkInput>): boolean {
  return updateRow(db, 'work', id, { ...patch, updated_at: now() }, WORK_COLUMNS);
}

/** 软删除 —— 健康检查需要保留"曾经存在过"的痕迹 */
export function softDeleteWork(db: Db, id: number): boolean {
  return updateRow(db, 'work', id, { deleted_at: now(), updated_at: now() }, WORK_COLUMNS);
}

export function restoreWork(db: Db, id: number): boolean {
  return updateRow(db, 'work', id, { deleted_at: null, updated_at: now() }, WORK_COLUMNS);
}

/** 硬删除（级联清掉 work_asset / season / episode / credit / playback_state 等） */
export function hardDeleteWork(db: Db, id: number): boolean {
  return db.prepare('DELETE FROM work WHERE id = ?').run(id).changes > 0;
}

export interface ListWorksOptions {
  kind?: WorkRow['kind'];
  /** 只看进了 Hero 候选的（首页轮播） */
  featuredOnly?: boolean;
  /** 默认排除软删除 */
  includeDeleted?: boolean;
  limit?: number;
  offset?: number;
}

export function listWorks(db: Db, opts: ListWorksOptions = {}): WorkRow[] {
  const where: string[] = [];
  const params: Record<string, BindValue> = {};

  if (opts.kind) {
    where.push('kind = @kind');
    params.kind = opts.kind;
  }
  if (opts.featuredOnly) {
    where.push('featured = 1');
  }
  if (!opts.includeDeleted) {
    where.push('deleted_at IS NULL');
  }

  const limit = opts.limit ?? 100;
  const offset = opts.offset ?? 0;
  params.limit = limit;
  params.offset = offset;

  const sql = `SELECT * FROM work
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY COALESCE(featured_order, 999999), year DESC
     LIMIT @limit OFFSET @offset`;

  return db.prepare(sql).all(params) as unknown as WorkRow[];
}

/** 按外部 ID 找（刮削去重用） */
export function findWorkByTmdb(db: Db, tmdbId: number): WorkRow | null {
  return (
    (db.prepare('SELECT * FROM work WHERE tmdb_id = ?').get(tmdbId) as unknown as WorkRow) ?? null
  );
}

/** 首页 Hero 候选：featured = 1 且未软删，按策展位次 */
export function listFeaturedWorks(db: Db, limit = 20): WorkRow[] {
  return db
    .prepare(
      `SELECT * FROM work
        WHERE featured = 1 AND deleted_at IS NULL
        ORDER BY COALESCE(featured_order, 999999), id
        LIMIT ?`,
    )
    .all(limit) as unknown as WorkRow[];
}

/** 进/出首页 Hero 候选 */
export function setFeatured(db: Db, id: number, featured: boolean, order?: number | null): boolean {
  return updateRow(db, 'work', id, {
    featured: b(featured) ?? 0,
    featured_order: order ?? null,
    updated_at: now(),
  }, WORK_COLUMNS);
}

/**
 * 全文检索（FTS5）。
 *
 * ⚠️ Q-e 已知限制：默认 unicode61 分词器把连续汉字当一个 token，
 *    '星际穿越'（整词）与 'bxcy'（keywords 拼音首字母）能命中，
 *    '星际'（2 字子串）不命中。暂不引入分词器。
 */
export function searchWorks(db: Db, query: string, limit = 50): WorkRow[] {
  const stmt = db.prepare(
    `SELECT w.* FROM fts_work f
       JOIN work w ON w.id = f.rowid
      WHERE fts_work MATCH @q
      ORDER BY bm25(fts_work)
      LIMIT @limit`,
  );
  return stmt.all({ q: query, limit }) as unknown as WorkRow[];
}

/** 批量取（合集解出后取成员详情） */
export function getWorksByIds(db: Db, ids: number[]): WorkRow[] {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT * FROM work WHERE id IN (${placeholders})`)
    .all(...ids) as unknown as WorkRow[];
  // 保持传入顺序（合集排序是有语义的）
  const map = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => map.get(id)).filter((r): r is WorkRow => Boolean(r));
}

/** 某部作品的最新进度（继续观看卡片用）—— 跨文件取最近一条 */
export function firstWorkOrNull(db: Db, id: number): WorkRow | null {
  return first([getWork(db, id)].filter((r): r is WorkRow => r !== null));
}
