/**
 * Service · 适配层（P9 Step 4 · **L5**）
 *
 * 六层位置：migration → repository → aggregation(L3) → rule resolver(L4) → **adapter（本层）** → UI
 *
 * ★★ 职责：只做**形状映射 + 展示决策**。
 *   ✅ snake_case → camelCase（`original_title→original`、`runtime_min→runtime`、`more_label→moreLabel`）
 *   ✅ ID 命名空间前缀（`<kind>:<id>` / `collection:` / `section:` / `album:`）
 *   ✅ UI 字段裁剪（`scope` / `atmosphere` / `key` / `label` / `featured` / `body` **一律不输出**）
 *   ✅ quality 串接入（**经 L4 `primaryFiles()` + `qualityOf()`**，与 quality resolver 同源、只查一次）
 *   ✅ palette 接入（**注入式 provider**，默认 null → UI 走程序化底图兜底）
 *   ✅ 空节点展示过滤（空合集剔除 / 空栏目整段不渲染 / 未归类不进大厅）
 *   ✅ progress 形状转换（`PlaybackStateRow` → `{pos, dur, episode?}`，见 C2）
 *   ✅ ID 反解（`getWork('movie:12')`）
 *
 * ★★ 硬边界（用户 2026-09-27 裁决）：
 *   ❌ **不 import repository**（本文件的 import 里**没有** repository 相对路径 —— 有 grep 断言，
 *      所以注释里也**不写出**那个字面量，免得断言被自己的注释命中）
 *   ❌ **不写 SQL**（没有 SELECT、没有 prepare 调用 —— 同上，有 grep 断言）
 *   ❌ **不解算 filter**（归 L4）
 *   ❌ **不写入数据库**（裁决 3：本轮 read-only）
 *
 * ★★ 契约修正（本次核对 `app.js` 时发现，已回写 L5 评审稿 §2.7）：
 *   · **C1**：`allLabel` 被 `app.js:1106` 真读（经 `channel()` 的**频道对象**，不是 `channelData`）
 *     → `channelData` **不输出** `allLabel`，但 **`channel()` / `visibleChannels()` 保留**
 *   · **C2**：`progress` 的 UI 形状是 `{pos, dur, episode?}`，不是 DB 行；DB 只存 `episode_id`，
 *     文案由**本层格式化**（`episodeLabel()`），数据库不加列
 *
 * ★ 待接（本步未实现，已在评审稿登记）：
 *   · `section(id)` / `collection(id)` 单实体 —— 第 6 步 UI 接入时按已知 channel 上下文实现
 *   · `jarvisPicks()` —— 需要 L3 提供 `source='ai'` 合集出口，本轮未授权新增
 *   · 所有写操作（收藏 / 评分 / 历史 / UI 编辑同步 / 专辑 push）—— 裁决 3，本轮不做
 *
 * 对应：docs/P9_STEP4_L5_ADAPTER_DESIGN_REVIEW.md（已确认）
 * 上游：docs/P9_STEP4_ADAPTER_CONTRACT.md（Step4-0 契约）
 */

import type {
  WorkBundle, CollectionBundle, SectionBundle, ChannelTree, LibraryStats,
} from './aggregation.ts';
import {
  loadSearchedWorks, loadChannelTree, loadFeaturedWorks, loadContinueWorks, loadRecentWorks, loadCollectionItems,
  loadWorksByPredicate, loadAlbums, loadChannels, countLibraryStats, loadSection, loadTmdbImageUrls, loadTmdbStillUrls, channelHasOrganization, loadDetailPresentation,
} from './aggregation.ts';
import type { CompiledPredicate } from './aggregation.ts';
import {
  makeRuleResolver, compilePredicate, compileScope, primaryFiles, qualityOf, episodeRefs,
} from './rule_resolver.ts';
import type { PrimaryFileRow, EpisodeRef } from './rule_resolver.ts';

// ------------------------------------------------------------------ 输出类型

export interface Palette {
  base: string;
  mid: string;
  accent: string;
  alt: string;
  lum: number;
}

/** ★ UI 的 progress 形状（C2）—— 不是 DB 行 */
export interface UiProgress {
  pos: number;
  dur: number;
  episode?: string;
}

export interface UiWork {
  id: string;                 // 'movie:12'
  title: string;
  original: string | null;
  year: number | null;
  kind: WorkBundle['work']['kind'];
  rating: number | null;
  runtime: number | null;
  overview: string | null;
  tmdbId: number | null;
  releaseDate: string | null;
  scrapeState: string;
  artwork: { poster: string | null; backdrop: string | null; still?: string | null; logo?: string | null };
  tagline: string | null;
  genres: string[];
  favorite: boolean;
  progress: UiProgress | null;
  /** ★ 来自 L4 quality resolver（`primaryFiles` + `qualityOf`），无 primary → null（不编造） */
  quality: string | null;
  /** ★ 来自注入的 palette provider；未注入 → null → UI 走程序化底图兜底 */
  palette: Palette | null;
}

/** Detail-only cache and local episode projection, kept off batch list payloads. */
export type UiWorkDetail = UiWork & ReturnType<typeof loadDetailPresentation>;

export interface UiCollection {
  id: string;                 // 'collection:7'
  name: string;
  subtitle: string | null;
  type: CollectionBundle['collection']['type'];
  source: CollectionBundle['collection']['source'];
  layout: CollectionBundle['collection']['layout'];
  section: string | null;     // 'section:3' | null
  items: UiWork[];
}

export interface UiSection {
  id: string;                 // 'section:3'
  name: string;
  kind: SectionBundle['section']['kind'];
  visible: number;
  channel: string;            // 频道 slug（不加前缀）
}

export interface UiChannel {
  id: string;                 // 频道 slug（**不加前缀**）
  name: string;
  kind: ChannelTree['channel']['kind'];
  /** ★ C1：`app.js:1106` 真读（`renderGrid` 的档案室标题）→ 单实体出口必须保留 */
  allLabel: string | null;
  theme: ChannelTree['channel']['theme'];
  moreLabel: string | null;
  visible: number;
  sortOrder: number;
}

/** ★ channelData —— UI 真读的**恰好 7 个**字段 */
export interface ChannelData {
  id: string;
  name: string;
  theme: ChannelTree['channel']['theme'];
  moreLabel: string | null;
  heroItems: UiWork[];
  /** 已剔除空段；元素形状 `{section, collections}`，`section` 可为 null（退化平铺） */
  sections: { section: UiSection | null; collections: UiCollection[] }[];
  /** 已剔除空合集（退化平铺时用） */
  collections: UiCollection[];
}

export interface UiAlbum {
  id: string;                 // 'album:7'
  title: string;
  pinned: boolean;
  works: UiWork[];
}

export interface NavItem {
  key: string;
  label: string;
}

export interface MediaInfo {
  resolution: string | null;
  hdr: string | null;
  audio: string | null;
  /** ★ 单位 = **字节**（契约 §2.3）；⛔ 此处**不做**任何单位/格式转换 —— 格式化属 UI 侧职责 */
  size: number | null;
  file: string | null;
  /* ★ Lumora 1.0 · `GAP-3b`（HY4 2026-10-11 第 25 轮裁定 §A，契约 **v1.6.4**）—— 新增两键。
     ⛔ 两键**均**映射**既有** `media_file` 列 ⇒ ⛔ **零 schema / 零迁移变更**。
     ⛔ `MediaInfo` 是 §2.3 **独立嵌套类型**，`UiWork` 仍 **14 键**。
     ⛔ 依赖 ffprobe 成功填充 ⇒ 本机（`ffprobe.exe` = 0 字节 WinGet 桩）**实测恒为 null**，
        ⛔ **不编造**、⛔ 不代填（HY4 裁定 §D）。 */
  /** 视频编码 —— 唯一来源 `media_file.video_codec`（ffprobe `codec_name` 原值）；⛔ 不与 `container` 混拼 */
  videoCodec: string | null;
  /** 字幕 —— 由 `media_file.subtitle_tracks`（JSON 数组）派生的**语言列表展示串** */
  subtitles: string | null;
}

/**
 * ★ T3.3 · ADD-1：播放层唯一入参 —— 契约 `§2.3 PlayableLocation` 的 TS 对应。
 *
 * - `uri` 唯一来源 = `StorageProvider.resolveUrl()`；**不解释 / 不拼接 / 不校验**
 * - `type` 唯一来源 = `StorageProvider.locationType()`（**Provider 自报**）；
 *   上层**禁止**由 `source.kind` 推导
 * - `type` 是**开放 string**，**不是 enum / 联合字面量** —— 已知取值
 *   (`local_file` / `webdav` / `network` / `stream` / `unknown`) 只作文档，不进类型
 * - **不落库、不建表、不进 `repository`**；跨 IPC 只传纯数据 `{ uri, type }`
 */
export interface PlayableLocation {
  uri: string;
  type: string;
}

// ------------------------------------------------------------------ 映射上下文

/**
 * ★ 一次性批量注入的映射上下文 —— 保证"取 N 部作品"**不会**变成 N 次查询。
 *
 * `files` 来自 **L4 `primaryFiles()`**（1 次），quality 与 mediaInfo **共用**它（B8）。
 * `palette` 是外部 visual service 的注入点（B5：默认不注入 → `null`）。
 * `episodes` 是 `episode_id → 文案` 的注入点（B6：文案由本层格式化，DB 不加列）。
 */
export interface AdaptContext {
  images?: Map<number, string>;
  /** Primary 16:9 still used by the continue-watching rail. */
  stills?: Map<number, string>;
  files?: Map<number, PrimaryFileRow | null>;
  palette?: (workId: number) => Palette | null;
  /** ★ B6：只装**原始数字**，文案由 `episodeLabel()` 在本层格式化（DB 不新增列） */
  episodes?: Map<number, EpisodeRef>;
}

// ------------------------------------------------------------------ 常量出口

/** 与 `mock.js` 的 `KIND_LABEL` 一致（7 处读取） */
export const KIND_LABEL: Record<string, string> = {
  movie: '电影',
  series: '剧集',
  documentary: '纪录片',
  anime: '动漫',
  variety: '综艺',
  homevideo: '家庭影像',
  other: '其他',
};

/**
 * ★ 必须留在 adapter —— `app.js:455` 直接调 `MOCK.imgAttrs(tier)`，迁走就要改 UI。
 * 取值对齐 P8 冻结的槽位阶梯（`IMG_TIERS`）。
 */
export function imgAttrs(tier: string): string {
  const t: Record<string, { load: string; prio: string }> = {
    heroFar: { load: 'eager', prio: 'high' },
    heroNear: { load: 'eager', prio: 'high' },
    chan: { load: 'eager', prio: 'high' },
    poster: { load: 'lazy', prio: 'auto' },
    thumb: { load: 'lazy', prio: 'low' },
    still: { load: 'lazy', prio: 'auto' },
  };
  const c = t[tier] ?? t['poster']!;
  return `loading="${c.load}" decoding="async" fetchpriority="${c.prio}"`;
}

/**
 * ★ B7：保持常量，不接真实系统检测。
 * （DB 化需要 L3 新增出口，本轮未授权；媒体库数量另走 `libraryStats()`）
 */
export const SYSTEM_STATUS = {
  sources: { value: '3 个数据源', note: '未连接', state: 'warn' },
  tmdb: { value: '未配置', note: '', state: 'warn' },
  player: { value: 'PotPlayer', note: '待接入', state: 'warn' },
  lastSync: null,
};

// ------------------------------------------------------------------ ID 命名空间

export function prefixWorkId(kind: string, id: number): string {
  return `${kind}:${id}`;
}

/** 反解 `'movie:12'` → `{kind, id}`；坏串 → null */
export function parseWorkId(prefixed: string): { kind: string; id: number } | null {
  const i = prefixed.indexOf(':');
  if (i <= 0) return null;
  const kind = prefixed.slice(0, i);
  const id = Number(prefixed.slice(i + 1));
  if (!Number.isInteger(id)) return null;
  return { kind, id };
}

// ------------------------------------------------------------------ 映射核心

/** 集数文案（B6：DB 只存 `episode_id`，文案在 adapter 生成） */
export function episodeLabel(seasonNumber: number | null, episodeNumber: number): string {
  return seasonNumber === null || seasonNumber === 0
    ? `第 ${episodeNumber} 集`
    : `S${seasonNumber}E${episodeNumber}`;
}

function toProgress(bundle: WorkBundle, ctx: AdaptContext): UiProgress | null {
  const ps = bundle.progress;
  // ★ A2 一致性：`progress` = **存在未完成记录**。已看完 → 不展示进度条，
  //   否则会出现"过了 progress 筛选却没有进度条 / 有进度条却筛选不到"的自相矛盾。
  if (!ps || ps.completed !== 0) return null;
  const dur = ps.duration_sec ?? (bundle.work.runtime_min ? bundle.work.runtime_min * 60 : 0);
  const ref = ps.episode_id !== null ? ctx.episodes?.get(ps.episode_id) : undefined;
  const episode = ref ? episodeLabel(ref.seasonNumber, ref.episodeNumber) : undefined;
  return episode === undefined
    ? { pos: ps.position_sec, dur }
    : { pos: ps.position_sec, dur, episode };
}

/** ★ 单作品映射（纯函数，零 IO） */
export function toWork(bundle: WorkBundle, ctx: AdaptContext = {}): UiWork {
  const w = bundle.work;
  const file = ctx.files?.get(w.id) ?? null;
  return {
    id: prefixWorkId(w.kind, w.id),
    title: w.title,
    original: w.original_title,
    year: w.year,
    kind: w.kind,
    rating: w.rating,
    runtime: w.runtime_min,
    overview: w.overview,
    tmdbId: w.tmdb_id,
    releaseDate: w.release_date,
    scrapeState: w.scrape_state,
    artwork: {
      poster: w.poster_asset_id ? ctx.images?.get(w.poster_asset_id) ?? null : null,
      backdrop: w.backdrop_asset_id ? ctx.images?.get(w.backdrop_asset_id) ?? null : null,
      still: ctx.stills?.get(w.id) ?? null,
      logo: w.logo_asset_id ? ctx.images?.get(w.logo_asset_id) ?? null : null,
    },
    tagline: w.tagline,
    genres: bundle.genres,
    favorite: bundle.favorite,
    progress: toProgress(bundle, ctx),
    // ★ quality 与 mediaInfo 同源：都来自 ctx.files（1 次查询），不重复查
    quality: ctx.files ? qualityOf(file) : null,
    palette: ctx.palette ? (ctx.palette(w.id) ?? null) : null,
  };
}

/** 批量映射（★ 不是 N 次：files / palette / episodes 都是批量的） */
export function toWorks(bundles: WorkBundle[], ctx: AdaptContext = {}): UiWork[] {
  return bundles.map((b) => toWork(b, ctx));
}

/**
 * ★ 一次性批量注入的映射上下文 —— 保证"取 N 部作品"**不会**变成 N 次查询。
 *
 * 查询成本：
 *   · `files` —— L4 `primaryFiles()`，**1 次**，quality 与 mediaInfo **共用**（B8）
 *   · `episodes` —— L4 `episodeRefs()`，**条件性 1 次**：没有 `episode_id` 就**不查**（B6）
 *   · `palette` —— 外部 visual service 注入（B5），**0 次**
 */
function contextFor(
  db: Parameters<typeof primaryFiles>[0],
  bundles: WorkBundle[],
  palette?: AdaptContext['palette'],
): AdaptContext {
  const ids = [...new Set(bundles.map((b) => b.work.id))];
  const images = loadTmdbImageUrls(db, bundles);
  const stills = loadTmdbStillUrls(db, bundles);

  // ★ B6：只有真的存在剧集进度才回查 episode（电影库 = 0 次）
  const episodeIds = [
    ...new Set(
      bundles
        .map((b) => b.progress?.episode_id)
        .filter((v): v is number => typeof v === 'number'),
    ),
  ];

  return {
    images,
    stills,
    files: primaryFiles(db, ids),
    palette,
    episodes: episodeIds.length > 0 ? episodeRefs(db, episodeIds) : undefined,
  };
}

// ------------------------------------------------------------------ Section / Collection

export function toSection(s: SectionBundle['section']): UiSection {
  return {
    id: `section:${s.id}`,
    name: s.name,
    kind: s.kind,
    visible: s.visible,
    channel: s.channel_id,
  };
}

export function toCollection(c: CollectionBundle, ctx: AdaptContext): UiCollection {
  return {
    id: `collection:${c.collection.id}`,
    name: c.collection.name,
    subtitle: c.collection.subtitle,
    type: c.collection.type,
    source: c.collection.source,
    layout: c.collection.layout,
    section: c.collection.section_id === null ? null : `section:${c.collection.section_id}`,
    items: toWorks(c.items, ctx),
  };
}

/**
 * ★ 空合集剔除：用 **`itemCount`**（L3 给的是 `limitPerCollection` **限制前**的真实条数）。
 *
 * ⚠️ 不能用 `items.length`：一旦上层传了 `limitPerCollection`，卡片被截断后
 *   `items.length` 会变小，非空合集会被误判成空（评审稿 §3 已定）。
 */
function nonEmptyBundle(c: CollectionBundle): boolean {
  return c.itemCount > 0;
}

/**
 * ★ 大厅可见的合集 = **排除未归类**（`section_id IS NULL`）。
 * D-013：未归类只在管理面板可见，大厅不渲染（`app.js:983` 注释确认）。
 */
function hallCollections(tree: ChannelTree): CollectionBundle[] {
  const visibleSections = new Set(tree.sections.filter(s => s.section.visible !== 0).map(s => s.section.id));
  return tree.collections.filter((c) => c.collection.section_id !== null && visibleSections.has(c.collection.section_id));
}

// ------------------------------------------------------------------ P0 · 大厅与首页

/**
 * ★ 频道大厅总入口。查询预算 **11 次**（L3 树 9 + L4 rule 1 + primaryFiles 1）。
 *
 * @returns `null` = 频道不存在
 */
export function channelData(
  db: Parameters<typeof loadChannelTree>[0],
  key: string,
  palette?: AdaptContext['palette'],
): ChannelData | null {
  const tree = loadChannelTree(db, key, { itemResolver: makeRuleResolver(db) });
  if (!tree) return null;

  const hall = hallCollections(tree);
  // Zero-configuration browsing uses the channel's actual scope, never demonstration records.
  // Hidden/custom organization remains authoritative and is never replaced.
  const defaults = channelHasOrganization(db, key) ? [] : loadWorksByPredicate(db,
    compileScope(tree.channel.scope), { limit: 40, newestFirst: true });
  const allBundles: WorkBundle[] = [...tree.hero];
  allBundles.push(...defaults);
  for (const b of hall) allBundles.push(...b.items);
  const ctx = contextFor(db, allBundles, palette);

  const heroItems = toWorks(tree.hero, ctx);

  // ★ B1：hero 为空 → 取**本频道第一条非空合集的前 3 部**（+0 次查询，不写死 UI）
  let fallbackHero: UiWork[] = [];
  if (heroItems.length === 0) {
    const first = hall.find(nonEmptyBundle);
    if (first) fallbackHero = toWorks(first.items.slice(0, 3), ctx);
    else fallbackHero = toWorks(defaults.slice(0, 5), ctx);
  }

  const sections: ChannelData['sections'] = tree.sections
    .map((s) => ({
      section: toSection(s.section),
      collections: s.collections.filter(nonEmptyBundle).map((c) => toCollection(c, ctx)),
    }))
    .filter((g) => g.collections.length > 0);   // ★ 空栏目整段不渲染（含标题）

  const flat = hall.filter(nonEmptyBundle).map((c) => toCollection(c, ctx));
  if (defaults.length) {
    // Read-only presentation group; "view all" opens the real channel scope.
    const collection: UiCollection = { id: '@scope:' + key, name: '最近入库', subtitle: '媒体库中的真实影片',
      type: 'list', source: 'rule', layout: 'rail', section: null, items: toWorks(defaults, ctx) };
    flat.push(collection);
    sections.push({ section: null, collections: [collection] });
  }

  return {
    id: tree.channel.id,
    name: tree.channel.name,
    theme: tree.channel.theme,
    moreLabel: tree.channel.more_label || '查看全部' + tree.channel.name,
    heroItems: heroItems.length > 0 ? heroItems : fallbackHero,
    sections,
    collections: flat,
  };
}

/** 首页 Hero（`work.featured`）。查询预算 **6 次** */
export function heroWorks(
  db: Parameters<typeof loadFeaturedWorks>[0],
  limit = 20,
  palette?: AdaptContext['palette'],
): UiWork[] {
  const bundles = loadFeaturedWorks(db, limit);
  return toWorks(bundles, contextFor(db, bundles, palette));
}

/** 继续观看。查询预算 **6 次** */
export function continueWorks(
  db: Parameters<typeof loadContinueWorks>[0],
  limit = 20,
  palette?: AdaptContext['palette'],
): UiWork[] {
  const bundles = loadContinueWorks(db, limit);
  return toWorks(bundles, contextFor(db, bundles, palette));
}

/**
 * 单个合集（档案室）。查询预算 **8 次**
 *
 * ★ P10 · T2.3：新增可选 `opts.limit` —— 契约 §4.1 `collection_items` 的 Request 是
 *   `{ id, limit? }`。**`limit: 0` = 只要元数据、`items: []`**（与 `channel_manage_data`
 *   的 `limitPerCollection: 0` 同语义）。不传 = 全部 items。
 */
export function collectionItems(
  db: Parameters<typeof loadCollectionItems>[0],
  id: string,
  palette?: AdaptContext['palette'],
  opts: { limit?: number } = {},
): UiCollection | null {
  const parsed = parseWorkId(id);
  const numeric = parsed ? parsed.id : Number(id);
  if (!Number.isInteger(numeric)) return null;

  const bundle = loadCollectionItems(db, numeric, { itemResolver: makeRuleResolver(db) });
  if (!bundle) return null;
  const c = toCollection(bundle, contextFor(db, bundle.items, palette));
  const limit = opts.limit;
  if (typeof limit === 'number' && Number.isInteger(limit) && limit >= 0) {
    c.items = c.items.slice(0, limit);
  }
  return c;
}

/**
 * 最近添加 / 最近观看（`GAP-2b`，契约 §4.1 `work_recent`）。查询预算 **6 次**
 *
 * ★ `kind` 是**必填**的闭集（`'added'` ／ `'played'`）—— ⛔ 不猜默认、⛔ 不静默兜底；
 *   非法值由 `ipc_host.ts` 的 `case 'work_recent'` 拦成 `validation_failed`（⛔ 零新增错误码）。
 * ★ 排序键（`created_at` / `last_played_at`）**只**用于服务端 `ORDER BY`，
 *   ⛔ **不出 DTO** —— `UiWork` 仍 **14 键**（HY4 第 23 轮明令）。
 */
export function recentWorks(
  db: Parameters<typeof loadRecentWorks>[0],
  kind: 'added' | 'played',
  limit = 20,
  palette?: AdaptContext['palette'],
): UiWork[] {
  const bundles = loadRecentWorks(db, kind, limit);
  return toWorks(bundles, contextFor(db, bundles, palette));
}

/** 按前缀反解取单部作品，并只读加载展示缓存与本地选集。 */
export function getWork(
  db: Parameters<typeof loadWorksByPredicate>[0],
  prefixedId: string,
  palette?: AdaptContext['palette'],
): UiWorkDetail | undefined {
  const parsed = parseWorkId(prefixedId);
  if (!parsed) return undefined;
  const predicate = compilePredicate({
    all: [{ f: 'id', op: 'eq', v: parsed.id }],
    any: [],
    sort: [],
  });
  const bundles = loadWorksByPredicate(db, predicate, { limit: 1 });
  const bundle = bundles[0];
  if (!bundle) return undefined;
  // ★ 前缀里的 kind 必须与实际一致 —— 否则 `anime:12` 能取到 movie 12
  if (bundle.work.kind !== parsed.kind) return undefined;
  return Object.assign(toWork(bundle, contextFor(db, [bundle], palette)), loadDetailPresentation(db, parsed.id));
}

/** 频道「全部作品」（用 `channel.scope`）。查询预算 **7 次**（含取频道 1 次） */
export function scopeWorks(
  db: Parameters<typeof loadWorksByPredicate>[0],
  key: string,
  palette?: AdaptContext['palette'],
): UiWork[] {
  const chans = loadChannels(db);
  const ch = chans.find((c) => c.id === key);
  const predicate: CompiledPredicate = ch ? compileScope(ch.scope) : { sql: '1 = 1', params: [] };
  const bundles = loadWorksByPredicate(db, predicate, { limit: 500 });
  return toWorks(bundles, contextFor(db, bundles, palette));
}

/** 按 kind 取（频道不存在时的兜底）。查询预算 **6 次** */
export function byKind(
  db: Parameters<typeof loadWorksByPredicate>[0],
  kind: string,
  palette?: AdaptContext['palette'],
): UiWork[] {
  const predicate = compilePredicate({
    all: [{ f: 'kind', op: 'eq', v: kind }],
    any: [],
    sort: [],
  });
  const bundles = loadWorksByPredicate(db, predicate, { limit: 500 });
  return toWorks(bundles, contextFor(db, bundles, palette));
}

/** 一级导航（首页占位 + 可见频道，顺序即导航顺序） */
export function navItems(db: Parameters<typeof loadChannels>[0]): NavItem[] {
  return [
    { key: 'home', label: '首页' },
    ...loadChannels(db).map((c) => ({ key: c.id, label: c.name })),
  ];
}

/**
 * 专辑（**B2：保持数组直出语义** —— 不为了统一强行改成别的形态）。
 * 第 6 步 UI 接入时把 `MOCK.ALBUMS` 的定义处换成 `albums(db)` 的返回值，**使用处一行不改**。
 */
export function albums(
  db: Parameters<typeof loadAlbums>[0],
  palette?: AdaptContext['palette'],
): UiAlbum[] {
  const bundles = loadAlbums(db);
  const all: WorkBundle[] = bundles.flatMap((b) => b.works);
  const ctx = contextFor(db, all, palette);
  return bundles.map((b) => ({
    id: `album:${b.collection.id}`,
    title: b.collection.name,
    pinned: b.collection.pinned === 1,
    works: toWorks(b.works, ctx),
  }));
}

// ------------------------------------------------------------------ P1 · 管理面板与设置

export function visibleChannels(db: Parameters<typeof loadChannels>[0]): UiChannel[] {
  return loadChannels(db).map(toChannel);
}

/**
 * 设置面板的频道列表（**含隐藏频道**）—— 与 `visibleChannels()` 的区别只在这一处参数。
 * ★ 仍然走 L3 `loadChannels`，**不 import repository**。
 */
export function managementChannels(db: Parameters<typeof loadChannels>[0]): UiChannel[] {
  return loadChannels(db, { visibleOnly: false }).map(toChannel);
}

/** ★ C1：`allLabel` 在这里保留（`app.js:1106` 真读） */
export function toChannel(c: ChannelTree['channel']): UiChannel {
  return {
    id: c.id,
    name: c.name,
    kind: c.kind,
    allLabel: c.all_label,
    theme: c.theme,
    moreLabel: c.more_label,
    visible: c.visible,
    sortOrder: c.sort_order,
  };
}

export function channel(
  db: Parameters<typeof loadChannels>[0],
  id: string,
): UiChannel | null {
  const c = loadChannels(db, { visibleOnly: false }).find((x) => x.id === id);
  return c ? toChannel(c) : null;
}

/**
 * 栏目管理三件套的数据源 —— ★ **一次** `loadChannelTree(visibleOnly:false, limitPerCollection:0)`，
 * 三个函数共享，避免三次树加载。`limitPerCollection: 0` 让它只算 `itemCount`、不加载作品。
 */
function managementTree(db: Parameters<typeof loadChannelTree>[0], channelId: string): ChannelTree | null {
  return loadChannelTree(db, channelId, { visibleOnly: false, limitPerCollection: 0 });
}

export function sectionsOfChannel(db: Parameters<typeof loadChannelTree>[0], channelId: string): UiSection[] {
  const tree = managementTree(db, channelId);
  return tree ? tree.sections.map((s) => toSection(s.section)) : [];
}

export function sectionGroups(
  db: Parameters<typeof loadChannelTree>[0],
  channelId: string,
): { section: UiSection; collections: UiCollection[] }[] {
  const tree = managementTree(db, channelId);
  if (!tree) return [];
  const ctx: AdaptContext = {};      // 管理面板只要条目数，不需要作品详情
  return tree.sections.map((s) => ({
    section: toSection(s.section),
    collections: s.collections.map((c) => toCollection(c, ctx)),
  }));
}

/** 未归类：管理面板可见、大厅不渲染（D-013） */
export function uncategorizedOf(
  db: Parameters<typeof loadChannelTree>[0],
  channelId: string,
): UiCollection[] {
  const tree = managementTree(db, channelId);
  if (!tree) return [];
  return tree.uncategorized.map((c) => toCollection(c, {}));
}

export function libraryStats(db: Parameters<typeof countLibraryStats>[0]): LibraryStats {
  return countLibraryStats(db);
}

// ------------------------------------------------------------------ P1 · 展示辅助

/** 纯派生（`app.js:1131`）：对已加载的作品去重取 genres */
export function genresOf(list: UiWork[]): string[] {
  return [...new Set(list.flatMap((w) => w.genres))];
}

/** ★ B5：palette 由注入的 provider 提供；未注入 → null（UI 走程序化底图兜底） */
export function paletteFor(w: UiWork, provider?: (workId: number) => Palette | null): Palette | null {
  if (!provider) return w.palette;
  const parsed = parseWorkId(w.id);
  return parsed ? (provider(parsed.id) ?? null) : null;
}

/**
 * `mediaInfoOf` —— **不额外查库**：复用 `ctx.files`（与 quality 同源，B8）。
 * @param ctx 由 `withFiles()` 构造；不传 → 全 null（不做兜底查询）
 */
export function mediaInfoOf(w: UiWork, ctx: AdaptContext = {}): MediaInfo | null {
  const parsed = parseWorkId(w.id);
  if (!parsed || !ctx.files) return null;
  const f = ctx.files.get(parsed.id);
  if (!f) return null;
  return {
    resolution: f.resolution_class,
    hdr: f.hdr_type,
    audio: f.audio_layout ?? (f.audio_channels ? `${f.audio_channels}ch` : null),
    size: f.size_bytes,
    file: f.file_name,
    // ★ `GAP-3b`（契约 v1.6.4）：既有列**原值** / 既有列的**确定性派生**
    videoCodec: f.video_codec,
    subtitles: subtitleLabelOf(f.subtitle_tracks),
  };
}

/**
 * ★ `GAP-3b`（契约 v1.6.4 · §2.3 第 7 键）—— `subtitle_tracks`（JSON 数组）→ **语言列表展示串**。
 *
 * 派生规则（⛔ 逐行不得变通）：
 *   ① `JSON.parse` ⇒ 失败（非法 JSON）/ 非数组 ⇒ **`null`** —— ⛔ **不抛异常**、⛔ 非错误
 *   ② 逐项取 `lang`（缺失 / 空 ⇒ `'und'`）→ **去重保序**
 *   ③ `'/'` 连接（如 `'chi/eng'`）；空数组 ⇒ **`null`**
 *
 * ★ 为什么只取 `lang`：外挂 / 内封的形态差异（`external` / `relPath` / `format`）属**更细粒度**信息，
 *   本轮 UI 只显示语言；⛔ 不读取 `title`（可能含剧透或乱码），⛔ 不凭 input 猜测语言。
 */
function subtitleLabelOf(raw: string | null): string | null {
  if (!raw) return null;
  let arr: unknown;
  try {
    arr = JSON.parse(raw);
  } catch {
    return null; // ⛔ 静默 → null（⛔ 不抛、⛔ 不伪造）
  }
  if (!Array.isArray(arr)) return null;
  const seen = new Set<string>();
  for (const it of arr) {
    const lang = (it as { lang?: unknown } | null)?.lang;
    seen.add(typeof lang === 'string' && lang.trim() !== '' ? lang.trim() : 'und');
  }
  if (seen.size === 0) return null;
  return [...seen].join('/');
}

// ------------------------------------------- Q2 · 给 Artwork 的调色板（string[]）

/** FNV-1a 32 位 —— 只为"同一个 id 恒得同一组颜色"，不用于任何安全场景 */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function hslHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0; let g = 0; let b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const m = l - c / 2;
  const to = (v: number): string =>
    Math.round(Math.min(1, Math.max(0, v + m)) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/**
 * ★★ **Q2**：给 `Artwork`（`artwork.js`）用的调色板 —— **UI contract 就是 `string[]`**。
 *
 * 为什么必须有它：`Artwork` 的 `getArtwork()` 会把 `work.palette` 直接交给
 * `generateArtwork(seed, palette, …)`，而后者按 **`palette[0]` / `palette[1 + i%(len-1)]` /
 * `palette[len-1]`** 取色 —— 传对象或 `null` 会**画出全黑画布**（唯一的白屏级故障）。
 *
 * ★ 三条硬约束（用户 2026-09-27 裁决）：
 *   ① UI contract 保持 `string[]`　② **不新增 DB 字段**、不进 L3/L4
 *   ③ **provider 不可用时用稳定 seed hash**，**同一个 `work.id` 必须恒得同一组颜色**
 *
 * @returns 长度 ≥ 2 的 hex 数组（有 palette 时是 4 个；无 palette 时 3 个）
 */
export function artworkPaletteOf(w: UiWork): string[] {
  if (w.palette) {
    return [w.palette.base, w.palette.mid, w.palette.accent, w.palette.alt];
  }
  const h = hash32(w.id);
  const hue = h % 360;
  return [
    hslHex(hue, 0.42, 0.13),                 // 底：暗
    hslHex((hue + 28) % 360, 0.52, 0.42),    // 中：主色
    hslHex((hue + 190) % 360, 0.38, 0.62),   // 亮：对比色
  ];
}

// ------------------------------------------- Q4 · 补齐 mock 既有的真实出口

/**
 * ★ Q4：全部作品（⌘K 的作品索引用，`app.js:1958`）。
 *
 * mock 有 `MOCK.WORKS` 全量数组；adapter 没有对应出口，UI 只能"自己拼装"（7 次 `byKind`）→ 补上。
 * 查询预算 **7 次**（predicate 5 + files 1 + episodes 1）。
 */
export function allWorks(
  db: Parameters<typeof loadWorksByPredicate>[0],
  limit = 500,
  palette?: AdaptContext['palette'],
): UiWork[] {
  const bundles = loadWorksByPredicate(db, compilePredicate({ all: [], any: [], sort: [] }), { limit });
  return toWorks(bundles, contextFor(db, bundles, palette));
}

/**
 * ★ Q4：批量取作品（`app.js:1227` 批量收藏 / `albumCard` 封面）。
 *
 * ★ 不能写成"循环调 `getWork()`" —— 那会是 **N × 6 次查询**。
 * 做法：一次 `id IN (...)` 谓词 + 一次 `primaryFiles`，再按前缀精确过滤（防 `movie:12` / `anime:12` 撞名）。
 *
 * 查询预算 **7 次**（与单部 `getWork` 同量级，与 N 无关）。
 */
export function getWorks(
  db: Parameters<typeof loadWorksByPredicate>[0],
  prefixedIds: string[],
  palette?: AdaptContext['palette'],
): UiWork[] {
  const wanted = new Set(prefixedIds);
  const numeric = [
    ...new Set(
      prefixedIds
        .map((s) => parseWorkId(s))
        .filter((p): p is { kind: string; id: number } => p !== null)
        .map((p) => p.id),
    ),
  ];
  if (numeric.length === 0) return [];

  const predicate = compilePredicate({
    all: [{ f: 'id', op: 'in', v: numeric }],
    any: [],
    sort: [],
  });
  const bundles = loadWorksByPredicate(db, predicate, { limit: Math.max(50, numeric.length * 2) });
  const hit = bundles.filter((b) => wanted.has(prefixWorkId(b.work.kind, b.work.id)));

  // ★ 保持**入参顺序**（album 封面/批量操作都依赖顺序，不是"库里的顺序"）
  const byId = new Map(hit.map((b) => [prefixWorkId(b.work.kind, b.work.id), b]));
  const ordered = prefixedIds
    .map((s) => byId.get(s))
    .filter((b): b is WorkBundle => b !== undefined);

  return toWorks(ordered, contextFor(db, ordered, palette));
}

/**
 * ★ Q4：第一部作品（`app.js:607/875` 封面不足 4 张时的兜底）。
 * 查询预算 **7 次**（`limit: 1`，成本与 `allWorks` 同量级，不走全表）。
 */
export function firstWork(
  db: Parameters<typeof loadWorksByPredicate>[0],
  palette?: AdaptContext['palette'],
): UiWork | null {
  const bundles = loadWorksByPredicate(db, compilePredicate({ all: [], any: [], sort: [] }), { limit: 1 });
  const b = bundles[0];
  return b ? toWork(b, contextFor(db, [b], palette)) : null;
}

/**
 * ★ Q4：单个合集（`app.js:1610/1790`，管理面板用）。
 * 查询预算 **9 次**（`loadCollectionItems` 8 + files 1）。
 *
 * @param id `'collection:7'` 或裸数字 `'7'` —— 两种都收（UI 里两种形态都出现过）
 */
export function collection(
  db: Parameters<typeof loadCollectionItems>[0],
  id: string,
  palette?: AdaptContext['palette'],
): UiCollection | null {
  const numeric = Number(parseWorkId(id) ? parseWorkId(id)!.id : id);
  if (!Number.isInteger(numeric)) return null;
  const bundle = loadCollectionItems(db, numeric, { itemResolver: makeRuleResolver(db) });
  if (!bundle) return null;
  return toCollection(bundle, contextFor(db, bundle.items, palette));
}

/**
 * ★ Q4：单个栏目（`app.js:1796/1814/1823/1832`，管理面板用）。
 * 查询预算 **1 次**（`loadSection`）。
 *
 * @param id `'section:3'` 或裸数字 `'3'`
 */
export function section(
  db: Parameters<typeof loadSection>[0],
  id: string,
): UiSection | null {
  const numeric = Number(parseWorkId(id) ? parseWorkId(id)!.id : id);
  if (!Number.isInteger(numeric)) return null;
  const row = loadSection(db, numeric);
  return row ? toSection(row) : null;
}

/** 供调用方自己构造 ctx（例如 UI 侧已有一批 primary file 时） */
export function withFiles(
  db: Parameters<typeof primaryFiles>[0],
  workIds: number[],
  palette?: AdaptContext['palette'],
): AdaptContext {
  return { files: primaryFiles(db, workIds), palette };
}

/**
 * Hero 构图（依赖 palette）。
 * ★ palette 未注入时**恒定居中** —— 不猜、不编造。
 */
export function subjectOf(w: UiWork): 'left' | 'center' | 'right' {
  if (!w.palette) return 'center';
  const lum = w.palette.lum;
  if (lum < 0.25) return 'left';
  if (lum > 0.75) return 'right';
  return 'center';
}

export function layoutFor(w: UiWork): 'left' | 'center' | 'right' {
  return subjectOf(w);
}

export function searchWorks(db: Parameters<typeof loadWorksByPredicate>[0], args: {query:string;kind?:string;genre?:string;limit:number}): UiWork[] {
 const all = [];
 if(args.kind)all.push({f:"kind",op:"eq" as const,v:args.kind});
 if(args.genre)all.push({f:"genres",op:"has_any" as const,v:[args.genre]});
 const bundles=loadSearchedWorks(db,compilePredicate({all,any:[],sort:[]}),args.query,args.limit);
 return toWorks(bundles,contextFor(db,bundles));
}
