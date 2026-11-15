/**
 * Service · 聚合查询层（P9 Step 4 · **L3**）
 *
 * 六层位置：migration → repository → **aggregation（本层）** → rule resolver → adapter → UI
 *
 * ★★ 职责边界（用户 2026-09-27 裁决，改这个文件前必读）：
 *   ✅ join 数据（8 张表一次取出并配对）
 *   ✅ 组织树结构（分组 / 稳定排序 / 去重 / 空值填充）
 *   ✅ 批量查询优化（一切用 `IN (...)`，杜绝 N+1）
 *   ❌ **不做** filter 规则解算 —— 归 L4（本层只把 `CompiledPredicate` 当不透明参数执行）
 *   ❌ **不做** sort 规则 —— 归 L4（本层只有"树结构的稳定排序"：`sort_order` / `id`）
 *   ❌ **不做** scope 判断 —— 归 L4（`channel.scope` 是一个 filter，由 L4 编译成谓词）
 *   ❌ **不做** UI 适配 —— 归 L5（**不产出 camelCase / ID 前缀 / quality 串 / palette / 百分比**）
 *
 * ★★ 输出是**领域树（DB 形状）**，不是 UI contract。
 *   `loadChannelTree()` 的返回**刻意不等于** `channelData(key)` —— 映射在 L5 做。
 *   本文件里出现任何 UI 专属字段名 = 越界。
 *
 * ★★ 保持数据完整性：**不剔除**空合集 / 空栏目（那是 L5 的展示决策），
 *   只额外给出 `itemCount` 让 L5 零成本判断。`itemCount` 是**真实条数**，
 *   不受 `limitPerCollection` 影响（否则 L5 会误判"这个合集只有 4 部"）。
 *
 * ★ 查询预算：**每频道 ≤ 10 次**（现状约 190）。`loadChannelTree` 自身 9 次，
 *   接上 L4 的批量 `itemResolver` 后 10 次。L4 的 quality resolver 是**额外 1 次**，
 *   本层不代它算 —— 成本不隐藏。
 *
 * 对应：docs/P9_STEP4_L3_AGGREGATION_DESIGN_REVIEW.md（本文件的设计依据）
 * 上游：docs/P9_STEP4_DATAFLOW_DESIGN.md（六层 + 8 条跨层禁令）
 * 下游：docs/P9_STEP4_ADAPTER_CONTRACT.md（L5 的映射目标，本层**不**实现）
 */

import type { BindValue, Db } from '../repository/db.ts';
export { readPresentation as loadDetailPresentation } from '../repository/presentation.ts';
import type {
  ArtworkRow, ChannelRow, CollectionRow, PlaybackStateRow, SectionRow, WorkRow,
} from '../repository/types.ts';
import { getChannel, listChannels, listVisibleChannels } from '../repository/channel.ts';
import {
  listSectionsByChannel, listVisibleSectionsByChannel,
} from '../repository/section.ts';
import { getCollection } from '../repository/collection.ts';
import { listFeaturedWorks } from '../repository/work.ts';
import { listContinueWatching, listRecentlyPlayedWorks } from '../repository/playback.ts';

// ------------------------------------------------------------------ 输出类型

/**
 * 一部作品 + 已配对的关联数据。
 *
 * ★ 全部是 DB 形状 —— 不含任何 UI 专属字段：
 *   无 ID 前缀（`work.id` 就是数字）、无 `quality` 串（L4）、无 `palette`（visual service）、
 *   `poster` 只给 `ArtworkRow`（URL 由 `Artwork.url()` 拼，本层不碰）。
 */
export interface WorkBundle {
  work: WorkRow;
  /** 主图变体（按槽位规格挑好）；无主图 → null，不编造 */
  poster: ArtworkRow | null;
  /** 进度：取**最近一条**，不跨版本合并（ADR-0004）。百分比换算在 UI */
  progress: PlaybackStateRow | null;
  /** 中文标签，来自 work_metadata → metadata(kind='genre').label */
  genres: string[];
  /** 来自 user_list(kind='favorite') + user_list_item。★ 本轮 read-only，不提供写口 */
  favorite: boolean;
}

export interface CollectionBundle {
  collection: CollectionRow;
  /** manual / ai / tmdb：来自 collection_item；rule：由 itemResolver 注入（未接入 → []） */
  items: WorkBundle[];
  /**
   * ★ 真实条数，**不受** `limitPerCollection` 影响。
   * 用途：L5 据此决定要不要剔除空合集（本层**不剔除**）。
   */
  itemCount: number;
}

export interface SectionBundle {
  section: SectionRow;
  collections: CollectionBundle[];
}

export interface ChannelTree {
  channel: ChannelRow;
  /** `channel.hero` JSON 解析后批量取回，**保持 JSON 里的顺序** */
  hero: WorkBundle[];
  sections: SectionBundle[];
  /** ★ 全部可见合集（含已归类 + 未归类），供无栏目时退化平铺 */
  collections: CollectionBundle[];
  /** 未归车子集（`section_id IS NULL`）—— 管理面板用；大厅渲染规则由 L5 决定 */
  uncategorized: CollectionBundle[];
}

/** 专辑（ADR-0002：album 已退役，合并于 collection）—— 合集 + 其作品 */
export interface AlbumBundle {
  collection: CollectionRow;
  works: WorkBundle[];
}

export interface LibraryStats {
  /** 未软删的作品总数 */
  total: number;
  /** 按 kind 计数（只含出现过的 kind） */
  byKind: Record<string, number>;
}

// ------------------------------------------------------------------ 输入类型

/**
 * ★ L4 编译好的谓词。本层**只当不透明参数用**，绝不解释 `{all,any,sort}` 语义。
 *
 * `sql` 是 WHERE 片段（形如 `rating >= ?`），**必须参数化**、不得含字面量。
 */
export interface CompiledPredicate {
  sql: string;
  params: BindValue[];
}

/**
 * 批量解算器：一次拿多个 collection 的条目 id —— 保证 N 个 rule 合集仍是 **1 次查询**。
 *
 * ★ 设计成**批量**（入参数组、返回 Map）而不是"每个 collection 一次"，
 *   这是守住 ≤10 次预算的关键（设计稿 §5.3）。
 */
export type ItemResolver = (collections: CollectionRow[]) => Map<number, number[]>;

/** 主图变体规格。默认对齐 P8 冻结的 `poster` 槽位（`IMG_TIERS.poster` = 400×600） */
export interface PosterSpec {
  tier: string;
  width: number;
  height: number;
}

export const DEFAULT_POSTER: PosterSpec = { tier: 'poster', width: 400, height: 600 };

export interface BundleOptions {
  /** 主图变体规格，默认 `DEFAULT_POSTER` */
  poster?: PosterSpec;
  /** rule 合集的条目来源（L4 注入）。**未注入时 rule 合集的 items 为 []** —— 正常的中间态 */
  itemResolver?: ItemResolver;
}

export interface TreeOptions extends BundleOptions {
  /** 每个合集最多取几条（卡片拼贴只需前 4~12 条）。**不影响 itemCount** */
  limitPerCollection?: number;
  /** 默认 true。false = 连隐藏的 section / collection 一起取（管理面板用） */
  visibleOnly?: boolean;
}

export interface ListOptions extends BundleOptions {
  limit?: number;
}

// ------------------------------------------------------------ 内部：批量装配

/** `IN (?,?,?)` 占位符展开。★ 只展开占位符，值永远走绑定参数 */
function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(', ');
}

function loadWorkRows(db: Db, ids: number[]): WorkRow[] {
  if (ids.length === 0) return [];
  // ★ 任何聚合结果都不应含软删作品 —— 这是数据卫生，不是展示规则
  return db
    .prepare(`SELECT * FROM work WHERE id IN (${placeholders(ids.length)}) AND deleted_at IS NULL`)
    .all(...ids) as unknown as WorkRow[];
}

function loadGenres(db: Db, ids: number[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  if (ids.length === 0) return out;
  const rows = db
    .prepare(
      `SELECT wm.work_id AS work_id, m.label AS label
         FROM work_metadata wm
         JOIN metadata m ON m.id = wm.metadata_id
        WHERE wm.work_id IN (${placeholders(ids.length)}) AND m.kind = 'genre'
        ORDER BY wm.work_id, COALESCE(m.sort_order, 999999), m.label`,
    )
    .all(...ids) as unknown as { work_id: number; label: string }[];

  for (const r of rows) {
    const arr = out.get(r.work_id);
    if (arr) arr.push(r.label);
    else out.set(r.work_id, [r.label]);
  }
  return out;
}

function loadFavorites(db: Db, ids: number[]): Set<number> {
  const out = new Set<number>();
  if (ids.length === 0) return out;
  const rows = db
    .prepare(
      `SELECT uli.work_id AS work_id
         FROM user_list_item uli
         JOIN user_list ul ON ul.id = uli.user_list_id
        WHERE uli.work_id IN (${placeholders(ids.length)}) AND ul.kind = 'favorite'`,
    )
    .all(...ids) as unknown as { work_id: number }[];

  for (const r of rows) out.add(r.work_id);
  return out;
}

function loadPosters(
  db: Db,
  assetIds: number[],
  spec: PosterSpec,
): Map<number, ArtworkRow> {
  const out = new Map<number, ArtworkRow>();
  if (assetIds.length === 0) return out;
  const rows = db
    .prepare(
      `SELECT * FROM artwork
        WHERE asset_id IN (${placeholders(assetIds.length)})
          AND tier = ? AND width = ? AND height = ?`,
    )
    .all(...assetIds, spec.tier, spec.width, spec.height) as unknown as ArtworkRow[];

  for (const r of rows) {
    if (!out.has(r.asset_id)) out.set(r.asset_id, r);
  }
  return out;
}

/**
 * 进度：每个 work 取**最近一条**（按 `last_played_at DESC`）。
 * ★ 不做跨版本合并 —— ADR-0004：换文件就是另一行。
 */
function loadProgress(db: Db, ids: number[]): Map<number, PlaybackStateRow> {
  const out = new Map<number, PlaybackStateRow>();
  if (ids.length === 0) return out;
  const rows = db
    .prepare(
      `SELECT * FROM playback_state
        WHERE work_id IN (${placeholders(ids.length)})
        ORDER BY last_played_at DESC`,
    )
    .all(...ids) as unknown as PlaybackStateRow[];

  for (const r of rows) {
    if (!out.has(r.work_id)) out.set(r.work_id, r);
  }
  return out;
}

interface BundleParts {
  genres: Map<number, string[]>;
  favorites: Set<number>;
  posters: Map<number, ArtworkRow>;
  progress: Map<number, PlaybackStateRow>;
}

/**
 * ★ 批量装配：4 次查询（genres / favorite / poster / progress）。
 * 传 `progress` 可省掉第 4 次（调用方已经查过 playback_state 时）。
 */
function loadParts(
  db: Db,
  rows: WorkRow[],
  spec: PosterSpec,
  progress?: Map<number, PlaybackStateRow>,
): BundleParts {
  const ids = rows.map((r) => r.id);
  const assetIds = [
    ...new Set(
      rows
        .map((r) => r.poster_asset_id)
        .filter((v): v is number => v !== null),
    ),
  ];

  return {
    genres: loadGenres(db, ids),
    favorites: loadFavorites(db, ids),
    posters: loadPosters(db, assetIds, spec),
    progress: progress ?? loadProgress(db, ids),
  };
}

function toBundle(w: WorkRow, parts: BundleParts): WorkBundle {
  const assetId = w.poster_asset_id;
  return {
    work: w,
    poster: assetId === null ? null : (parts.posters.get(assetId) ?? null),
    progress: parts.progress.get(w.id) ?? null,
    genres: parts.genres.get(w.id) ?? [],
    favorite: parts.favorites.has(w.id),
  };
}

function bundleOf(rows: WorkRow[], parts: BundleParts): WorkBundle[] {
  return rows.map((r) => toBundle(r, parts));
}

/** collection_item 批量取（1 次查询） */
function loadItemIds(db: Db, collectionIds: number[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  if (collectionIds.length === 0) return out;
  const rows = db
    .prepare(
      `SELECT collection_id, work_id FROM collection_item
        WHERE collection_id IN (${placeholders(collectionIds.length)})
        ORDER BY collection_id, sort_order, work_id`,
    )
    .all(...collectionIds) as unknown as { collection_id: number; work_id: number }[];

  for (const r of rows) {
    const arr = out.get(r.collection_id);
    if (arr) arr.push(r.work_id);
    else out.set(r.collection_id, [r.work_id]);
  }
  return out;
}

/**
 * 解析条数限制后的 id 列表。
 * ★ 返回 `{ ids, itemCount }` —— `itemCount` 是**限制前**的真实条数。
 */
function applyLimit(ids: number[], limit?: number): { ids: number[]; itemCount: number } {
  const itemCount = ids.length;
  if (limit === undefined || limit < 0 || limit >= itemCount) return { ids, itemCount };
  return { ids: ids.slice(0, limit), itemCount };
}

/** `channel.hero` = JSON `[work_id...]`。坏数据 → []（不让一个坏 JSON 炸掉整页） */
function parseHeroIds(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is number => typeof v === 'number' && Number.isInteger(v));
  } catch {
    return [];
  }
}

function uniq(ids: number[]): number[] {
  return [...new Set(ids)];
}

/**
 * 把 collection 列表组装成 `CollectionBundle[]`。
 *
 * @param idSource 每个 collection 的条目 id（已含 rule 解算结果）
 */
function buildCollectionBundles(
  collections: CollectionRow[],
  idSource: (c: CollectionRow) => number[],
  byWorkId: Map<number, WorkBundle>,
  limit?: number,
): CollectionBundle[] {
  return collections.map((c) => {
    const { ids, itemCount } = applyLimit(idSource(c), limit);
    const items = ids
      .map((id) => byWorkId.get(id))
      .filter((b): b is WorkBundle => b !== undefined);
    return { collection: c, items, itemCount };
  });
}

// ------------------------------------------------------------------ P0 · 核心

/** Include hidden/deleted organization when deciding whether a channel is unconfigured. */
export function channelHasOrganization(db: Db, key: string): boolean {
  return Boolean(db.prepare(`SELECT 1 FROM section WHERE channel_id=?
    UNION ALL SELECT 1 FROM collection WHERE channel_id=? LIMIT 1`).get(key, key));
}

/**
 * ★ 频道大厅一次成型（**P0**）。
 *
 * 查询预算：**9 次**（接上 `itemResolver` 后 10 次）。
 *
 * @returns `null` = 频道不存在
 */
export function loadChannelTree(
  db: Db,
  channelId: string,
  opts: TreeOptions = {},
): ChannelTree | null {
  const channel = getChannel(db, channelId);                                  // 1
  if (!channel) return null;

  const visibleOnly = opts.visibleOnly !== false;
  const sections = visibleOnly                                                // 2
    ? listVisibleSectionsByChannel(db, channelId)
    : listSectionsByChannel(db, channelId);

  // 3：一次取回本频道**全部**合集（含未归类），避免分两次查
  const visSql = visibleOnly ? 'AND visible = 1' : '';
  const collections = db
    .prepare(
      `SELECT * FROM collection
        WHERE channel_id = ? AND deleted_at IS NULL ${visSql}
        ORDER BY sort_order, id`,
    )
    .all(channelId) as unknown as CollectionRow[];

  const itemIds = loadItemIds(db, collections.map((c) => c.id));              // 4

  // 5（可选）：rule 合集**没有** collection_item，只能实时解算（ADR-0015 已否决物化）。
  //   未注入 resolver → 解算结果是空 Map → rule 合集 items = []（正常的中间态，见设计稿 §5.4）
  const ruleCols = collections.filter((c) => c.source === 'rule');
  const resolved = opts.itemResolver && ruleCols.length > 0
    ? opts.itemResolver(ruleCols)
    : new Map<number, number[]>();

  const idOf = (c: CollectionRow): number[] =>
    c.source === 'rule' ? (resolved.get(c.id) ?? []) : (itemIds.get(c.id) ?? []);

  const heroIds = parseHeroIds(channel.hero);
  const needIds = uniq([
    ...heroIds,
    ...collections.flatMap((c) => applyLimit(idOf(c), opts.limitPerCollection).ids),
  ]);

  const workRows = loadWorkRows(db, needIds);                                 // 6
  const parts = loadParts(db, workRows, opts.poster ?? DEFAULT_POSTER);       // 7–10
  const byWorkId = new Map(workRows.map((r) => [r.id, toBundle(r, parts)]));

  const bundles = buildCollectionBundles(
    collections, idOf, byWorkId, opts.limitPerCollection,
  );

  const byCollectionId = new Map(bundles.map((b) => [b.collection.id, b]));

  return {
    channel,
    hero: heroIds
      .map((id) => byWorkId.get(id))
      .filter((b): b is WorkBundle => b !== undefined),
    sections: sections.map((s) => ({
      section: s,
      collections: bundles.filter((b) => b.collection.section_id === s.id),
    })),
    collections: bundles,
    // ★ 严格按 `section_id IS NULL` 语义。指向不存在 / 隐藏栏目的合集**不算**未归类，
    //   它们仍出现在上面的 `collections` 平铺列表里（本层不剔除任何数据节点）。
    uncategorized: collections
      .filter((c) => c.section_id === null)
      .map((c) => byCollectionId.get(c.id))
      .filter((b): b is CollectionBundle => b !== undefined),
  };
}

/**
 * ★ 频道列表（**L3 基础聚合出口**，B9 裁决 2026-09-27）。
 *
 * 为什么需要它：`navItems()` / `visibleChannels()` 要频道列表，而 **L5 不允许直接 `import repository`**
 * —— 频道列表是**领域聚合数据**，不是 adapter 职责。六层必须保持
 * `Repository → L3 Aggregation → L5 Adapter → UI Contract`。
 *
 * ★ 输出 `ChannelRow[]`（**DB 形状**）—— **不产出任何 UI 显示字段**
 * （不 camelCase、不加前缀、不派生 `label`），那是 L5 的事。
 *
 * 查询预算：**1 次**。
 *
 * @param opts.visibleOnly 默认 true（可见频道，按 `sort_order`）；false = 含隐藏（设置面板用）
 */
export function loadChannels(db: Db, opts: { visibleOnly?: boolean } = {}): ChannelRow[] {
  return opts.visibleOnly === false ? listChannels(db) : listVisibleChannels(db);
}

/**
 * ★ 单个栏目（**UI Integration · S0 纯新增**）。
 *
 * 为什么需要它：L5 的 `section(id)` 出口要按 id 取一个栏目，而 **L5 不允许 import repository**
 * （与 B9 `loadChannels()` 完全同一条理由）。
 *
 * ★ 输出 `SectionRow`（**DB 形状**）—— 不产出任何 UI 显示字段。
 * 查询预算：**1 次**。
 *
 * @returns `null` = 栏目不存在
 */
export function loadSection(db: Db, sectionId: number): SectionRow | null {
  const rows = db
    .prepare('SELECT * FROM section WHERE id = ?')
    .all(sectionId) as unknown as SectionRow[];
  return rows.length > 0 ? rows[0]! : null;
}

/**
 * 首页 Hero 候选（**P0**）：`work.featured = 1`，按策展位次。
 * 查询预算：**5 次**（1 + 装配 4）。
 */
export function loadFeaturedWorks(db: Db, limit = 20, opts: BundleOptions = {}): WorkBundle[] {
  const rows = listFeaturedWorks(db, limit);                                  // 1
  const parts = loadParts(db, rows, opts.poster ?? DEFAULT_POSTER);           // 2–5
  return bundleOf(rows, parts);
}

/**
 * 「最近添加 / 最近观看」（**P1**，★ Lumora 1.0 · `GAP-2b`，契约 §4.1 `work_recent`）。
 *
 * ★★ 排序纪律（HY4 第 23 轮明令）：
 *   · `kind='added'`  ⇒ **`work.created_at` DESC**（同值再按 `id` DESC 兜底 ⇒ 同秒入库也稳定）；
 *   · `kind='played'` ⇒ **`playback_state.last_played_at` DESC**（既有真实列，⛔ 不编造）。
 *   ⛔ 本层**不做**任何"人工维护的假排序"（如按 `id` 逆序冒充时间序）。
 * ⛔ **`loadWorkRows()` 不保证顺序**（`IN (...)` 的返回序）⇒ `'played'` 分支必须**显式按
 *   真实 `last_played_at` 序重建**，否则前端会拿到乱序 rail。
 *
 * 查询预算：**5 次**（`added`：work 1 + 装配 4；`played`：playback 1 + work 1 + 装配 3）。
 */
export function loadRecentWorks(
  db: Db,
  kind: 'added' | 'played',
  limit = 20,
  opts: BundleOptions = {},
): WorkBundle[] {
  if (kind === 'added') {
    const rows = db
      .prepare(
        `SELECT * FROM work
          WHERE deleted_at IS NULL
          ORDER BY created_at DESC, id DESC
          LIMIT ?`,
      )
      .all(limit) as unknown as WorkRow[];                                    // 1
    const parts = loadParts(db, rows, opts.poster ?? DEFAULT_POSTER);         // 2–5
    return bundleOf(rows, parts);
  }

  const recent = listRecentlyPlayedWorks(db, limit);                          // 1
  const workIds = recent.map((r) => r.work_id);
  const rows = loadWorkRows(db, workIds);                                     // 2
  // ★ 按真实 `last_played_at` 序重建（`loadWorkRows` 不保证顺序）
  const rank = new Map<number, number>();
  workIds.forEach((id, i) => rank.set(id, i));
  rows.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  const parts = loadParts(db, rows, opts.poster ?? DEFAULT_POSTER);           // 3–5
  return bundleOf(rows, parts);
}

/**
 * 单个合集的成员（**P0**，档案室用）。
 * 查询预算：**≤ 7 次**（collection 1 + item 1 + work 1 + 装配 4）。
 *
 * @returns `null` = 合集不存在
 */
export function loadCollectionItems(
  db: Db,
  collectionId: number,
  opts: ListOptions = {},
): CollectionBundle | null {
  const collection = getCollection(db, collectionId);                         // 1
  if (!collection) return null;

  let ids: number[] = [];
  if (collection.source === 'rule') {
    // rule 合集没有 collection_item —— 只能靠 L4 解算（未注入 → []，中间态）
    ids = opts.itemResolver ? (opts.itemResolver([collection]).get(collectionId) ?? []) : [];
  } else {
    ids = loadItemIds(db, [collectionId]).get(collectionId) ?? [];            // 2
  }

  const { ids: cut, itemCount } = applyLimit(ids, opts.limit);
  const rows = loadWorkRows(db, cut);                                         // 3
  const parts = loadParts(db, rows, opts.poster ?? DEFAULT_POSTER);           // 4–7

  return { collection, items: bundleOf(rows, parts), itemCount };
}

// ---------------------------------------------------------------------- P1

/**
 * 「继续观看」（**P1**）：未看完、按最近播放倒序。
 * 查询预算：**5 次**（playback 1 + work 1 + 装配 3 —— 进度已在前一步拿到，省 1 次）。
 */
export function loadContinueWorks(db: Db, limit = 20, opts: BundleOptions = {}): WorkBundle[] {
  const states = listContinueWatching(db, limit);                             // 1

  // 同一部作品可能有多个版本（多个 media_file）→ 去重，保留**最近**那条
  const progress = new Map<number, PlaybackStateRow>();
  const workIds: number[] = [];
  for (const s of states) {
    if (progress.has(s.work_id)) continue;
    progress.set(s.work_id, s);
    workIds.push(s.work_id);
  }

  const rows = loadWorkRows(db, workIds);                                     // 2
  const parts = loadParts(db, rows, opts.poster ?? DEFAULT_POSTER, progress); // 3–5
  return bundleOf(rows, parts);
}

/**
 * 专辑（**P1**）。ADR-0002：album 已退役，合并于 collection。
 *
 * ★ 取数口径：可见、未软删、且（`pinned = 1` **或** `owner = 'user'`）的合集。
 *   只用 DB 既有列，**不新增列、不改 schema**；若 L5 另有"哪些算专辑"的口径，改这里一行即可。
 *
 * 查询预算：**≤ 7 次**（collection 1 + item 1 + rule 解算 1 + work 1 + 装配 4）。
 */
export function loadAlbums(db: Db, opts: ListOptions = {}): AlbumBundle[] {
  const collections = db
    .prepare(
      `SELECT * FROM collection
        WHERE deleted_at IS NULL AND visible = 1 AND (pinned = 1 OR owner = 'user')
        ORDER BY pinned DESC, sort_order, id`,
    )
    .all() as unknown as CollectionRow[];                                     // 1

  const itemIds = loadItemIds(db, collections.map((c) => c.id));              // 2

  const ruleCols = collections.filter((c) => c.source === 'rule');
  const resolved = opts.itemResolver && ruleCols.length > 0                   // 3
    ? opts.itemResolver(ruleCols)
    : new Map<number, number[]>();

  const idOf = (c: CollectionRow): number[] =>
    c.source === 'rule' ? (resolved.get(c.id) ?? []) : (itemIds.get(c.id) ?? []);

  const needIds = uniq(collections.flatMap((c) => applyLimit(idOf(c), opts.limit).ids));
  const rows = loadWorkRows(db, needIds);                                     // 4
  const parts = loadParts(db, rows, opts.poster ?? DEFAULT_POSTER);           // 5–8
  const byWorkId = new Map(rows.map((r) => [r.id, toBundle(r, parts)]));

  return collections.map((c) => ({
    collection: c,
    works: applyLimit(idOf(c), opts.limit).ids
      .map((id) => byWorkId.get(id))
      .filter((b): b is WorkBundle => b !== undefined),
  }));
}

/**
 * 媒体库统计（**P1**，设置面板摘要用）。
 * 查询预算：**2 次**（非每频道调用，不计入 ≤10 预算）。
 *
 * ★ 只统计 DB 里有的事实。`SYSTEM_STATUS` 的 tmdb / player / lastSync 属配置与外部状态，
 *   **不由本层编造** —— 归 L5 或配置层。
 */
export function countLibraryStats(db: Db): LibraryStats {
  const totalRow = db
    .prepare('SELECT count(*) AS n FROM work WHERE deleted_at IS NULL')
    .get() as unknown as { n: number };                                       // 1

  const kindRows = db
    .prepare(
      `SELECT kind, count(*) AS n FROM work
        WHERE deleted_at IS NULL
        GROUP BY kind
        ORDER BY kind`,
    )
    .all() as unknown as { kind: string; n: number }[];                       // 2

  const byKind: Record<string, number> = {};
  for (const r of kindRows) byKind[r.kind] = r.n;

  return { total: totalRow.n, byKind };
}

/**
 * 按谓词取作品（**P1**）：`scopeWorks()` 与档案室筛选的底座。
 * 查询预算：**5 次**（work 1 + 装配 4）。
 *
 * ★ 谓词由 **L4** 编译，本层不解释 `{all,any,sort}` 语义。
 * ★ 排序属 L4 —— 本层只保证**输出稳定**（`ORDER BY id`），这不是业务排序规则。
 */
export function loadWorksByPredicate(
  db: Db,
  predicate: CompiledPredicate,
  opts: ListOptions & { newestFirst?: boolean } = {},
): WorkBundle[] {
  const limit = opts.limit ?? 50;
  const where = predicate.sql.trim();
  const order = opts.newestFirst ? 'id DESC' : 'id';
  const sql = where.length > 0
    ? `SELECT * FROM work WHERE deleted_at IS NULL AND (${where}) ORDER BY ${order} LIMIT ?`
    : `SELECT * FROM work WHERE deleted_at IS NULL ORDER BY ${order} LIMIT ?`;

  const rows = db
    .prepare(sql)
    .all(...predicate.params, limit) as unknown as WorkRow[];                // 1
  const parts = loadParts(db, rows, opts.poster ?? DEFAULT_POSTER);          // 2–5
  return bundleOf(rows, parts);
}

/** Primary remote artwork, read in one batch for all works (no N+1). */
export function loadTmdbImageUrls(db: Db, bundles: WorkBundle[]): Map<number, string> {
  const assetIds = [...new Set(bundles.flatMap(b => [b.work.poster_asset_id, b.work.backdrop_asset_id, b.work.logo_asset_id])
    .filter((id): id is number => id != null))];
  const images = new Map<number, string>();
  if (assetIds.length) {
    const rows = db.prepare(`SELECT id, remote_url FROM asset WHERE id IN (${placeholders(assetIds.length)}) AND origin = 'tmdb'`)
      .all(...assetIds) as unknown as { id: number; remote_url: string | null }[];
    for (const row of rows) if (row.remote_url) images.set(row.id, row.remote_url);
  }
  return images;
}

/**
 * Primary 16:9 still for the continue-watching rail.
 *
 * The work row has no still foreign key. A still may be linked through
 * work_asset, while TMDB presentation data keeps the provider backdrop list
 * in its rebuildable cache. Read both sources in batches and prefer an
 * explicitly linked still before the cached presentation image.
 */
export function loadTmdbStillUrls(db: Db, bundles: WorkBundle[]): Map<number, string> {
  const ids = [...new Set(bundles.map((b) => b.work.id))];
  const stills = new Map<number, string>();
  if (ids.length === 0) return stills;

  const linked = db.prepare(`
    SELECT wa.work_id AS work_id, a.remote_url AS remote_url
      FROM work_asset wa
      JOIN asset a ON a.id = wa.asset_id
     WHERE wa.work_id IN (${placeholders(ids.length)})
       AND wa.role = 'still' AND wa.is_primary = 1
       AND a.remote_url IS NOT NULL
     ORDER BY wa.work_id, wa.sort_order
  `).all(...ids) as unknown as { work_id: number; remote_url: string | null }[];
  for (const row of linked) {
    if (row.remote_url && !stills.has(row.work_id)) stills.set(row.work_id, row.remote_url);
  }

  const missing = ids.filter((id) => !stills.has(id));
  if (missing.length === 0) return stills;
  const cached = db.prepare(`
    SELECT p.work_id, p.payload FROM work_presentation p
      JOIN work w ON w.id = p.work_id AND w.tmdb_id = p.tmdb_id
     WHERE p.work_id IN (${placeholders(missing.length)}) AND w.deleted_at IS NULL
  `).all(...missing) as unknown as { work_id: number; payload: string }[];
  for (const row of cached) {
    if (stills.has(row.work_id)) continue;
    try {
      const data = JSON.parse(row.payload) as { stills?: unknown };
      const first = data && Array.isArray(data.stills)
        ? data.stills.find((url): url is string => typeof url === 'string' && /^https:\/\/image\.tmdb\.org\/t\/p\//.test(url))
        : null;
      if (first) stills.set(row.work_id, first);
    } catch { /* Rebuildable cache; ignore malformed presentation data. */ }
  }
  return stills;
}

/** Literal title substring matching; domain filters are applied before LIMIT. */
export function loadSearchedWorks(db: Db, predicate: CompiledPredicate, query: string, limit: number): WorkBundle[] {
 const p = {sql: `(${predicate.sql}) AND (instr(lower(work.title), lower(?)) > 0 OR instr(lower(coalesce(work.original_title, '')), lower(?)) > 0)`, params: [...predicate.params, query, query]};
 return loadWorksByPredicate(db,p,{limit,newestFirst:true});
}
