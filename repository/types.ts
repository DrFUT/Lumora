/**
 * MyCinema · 行类型
 *
 * 与 src-tauri/migrations/0001_init.sql 逐列对应。
 * 生成依据：docs/DB_SCHEMA_REFERENCE.md（由 tools/schema_dump.py 从实际迁移导出）
 *
 * 约定：
 *  - SQLite 里没有布尔，0/1 存 INTEGER → 行类型里统一用 number（0 | 1）。
 *  - 时间统一 UTC Unix 秒（number）。
 *  - JSON 列在行类型里是 string | null，调用方自行 JSON.parse。
 */

// ---------------------------------------------------------------- 图片资源域

/** ★ 图片资源。不是视频文件 —— 视频文件是 MediaFileRow。 */
export interface AssetRow {
  id: number;
  kind: 'poster' | 'backdrop' | 'still' | 'profile' | 'logo' | 'cover' | 'thumb';
  origin: 'tmdb' | 'local_extract' | 'user' | 'generated';
  remote_url: string | null;
  local_path: string | null;
  source_hash: string | null;
  content_hash: string | null;
  width: number | null;
  height: number | null;
  ratio: number | null;
  dominant_color: string | null;
  palette: string | null;
  blurhash: string | null;
  file_size: number | null;
  status: 'pending' | 'ready' | 'failed' | 'missing';
  ref_count: number;
  cached_at: number | null;
  last_access: number | null;
  created_at: number;
  updated_at: number;
}

/** 图片的尺寸变体。virtual = 未落盘但可推导。 */
export interface ArtworkRow {
  id: number;
  asset_id: number;
  tier: string; // 对齐 P8 槽位阶梯：poster|thumb|heroFar|heroNear|chan|still
  slot: string | null;
  width: number;
  height: number;
  local_path: string | null;
  status: 'virtual' | 'ready' | 'failed';
  transform: string | null;
  file_size: number | null;
  last_access: number | null;
  created_at: number;
  updated_at: number;
}

/** 作品 ↔ 图片（ADR-0001 的一对多关系） */
export interface WorkAssetRow {
  work_id: number;
  asset_id: number;
  role: 'poster' | 'backdrop' | 'logo' | 'still';
  is_primary: number;
  sort_order: number;
  origin: string | null;
  note: string | null;
  created_at: number;
}

// -------------------------------------------------------------------- 作品域

export interface WorkRow {
  id: number;
  kind: 'movie' | 'series' | 'documentary' | 'anime' | 'variety' | 'homevideo' | 'other';
  title: string;
  original_title: string | null;
  sort_title: string | null;
  year: number | null;
  release_date: string | null;
  overview: string | null;
  tagline: string | null;
  runtime_min: number | null;
  rating: number | null;
  user_rating: number | null;
  vote_count: number | null;
  tmdb_id: number | null;
  imdb_id: string | null;
  douban_id: string | null;
  tvdb_id: number | null;
  poster_asset_id: number | null;
  backdrop_asset_id: number | null;
  logo_asset_id: number | null;
  scrape_state: 'pending' | 'matched' | 'confirmed' | 'failed' | 'ignored';
  scraped_at: number | null;
  locked_fields: string | null;
  featured: number;
  featured_order: number | null;
  keywords: string | null;
  trailer_path: string | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface SeasonRow {
  id: number;
  work_id: number;
  season_number: number;
  name: string | null;
  overview: string | null;
  poster_asset_id: number | null;
  air_date: string | null;
  created_at: number;
  updated_at: number;
}

export interface EpisodeRow {
  id: number;
  season_id: number | null;
  work_id: number;
  episode_number: number;
  absolute_number: number | null;
  title: string | null;
  overview: string | null;
  air_date: string | null;
  runtime_min: number | null;
  still_asset_id: number | null;
  rating: number | null;
  created_at: number;
  updated_at: number;
}

export interface PersonRow {
  id: number;
  name: string;
  original_name: string | null;
  sort_name: string | null;
  tmdb_id: number | null;
  imdb_id: string | null;
  biography: string | null;
  birthday: string | null;
  deathday: string | null;
  place_of_birth: string | null;
  gender: number | null;
  known_for_department: string | null;
  profile_asset_id: number | null;
  popularity: number | null;
  scraped_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface CreditRow {
  id: number;
  person_id: number;
  work_id: number;
  job: string;
  character_name: string | null;
  cast_order: number | null;
  department: string | null;
}

export interface MetadataRow {
  id: number;
  kind: 'genre' | 'country' | 'tag' | 'studio' | 'award' | 'keyword' | 'language';
  slug: string;
  label: string;
  external_id: string | null;
  sort_order: number | null;
  created_at: number;
}

// ------------------------------------------------------------ 视频文件域（★）

export interface SourceRow {
  id: number;
  kind: 'local' | 'webdav' | 'openlist' | 'smb';
  name: string;
  config: string | null;
  secret_ref: string | null;
  enabled: number;
  last_online_at: number | null;
  last_error: string | null;
  created_at: number;
  updated_at: number;

  /* ---- 0004_webdav.sql 新增（S6 缓存层） ----
     见 docs/WEBDAV_PROVIDER_DESIGN.md §4.3 / §4.4 */

  /** ★ L0 身份指纹：只回答"是不是同一个源"，**不**回答"内容变没变" */
  fingerprint: string | null;
  /** ★ Q-aa：目录 etag 短路开关，**默认 0**（正确性优先于性能） */
  trust_dir_etag: number;

  /* ---- 0005_webdav_range.sql 新增（S6-3 裁决 Q-aj / Q-al） ----
     见 docs/S6-3_CONFIRMATION.md §4、ADR-0021 */

  /**
   * ★ Range 能力三态（**仅展示**，★ 不参与任何逻辑判定）。
   *
   * 判定永远走内存里**当轮实测**的结果；本列只是"上一次看到的结论"。
   * 原因：服务端能力会变（换网关 / CDN / 账号 / 升级），陈旧值参与判定 = 静默错误。
   */
  range_capability: RangeCapability;
  /** 上次实测时间（Unix 秒）。NULL = 从未实测。展示时须连它一起呈现新鲜度 */
  range_checked_at: number | null;
}

/**
 * ★ Range 区间读取能力 —— **三态**，不是二态。
 *
 * 定义在 repository 层（而不是 scanner 层），因为 `source` 表的列也用这个类型，
 * 而分层上 repository **不得**反向依赖 scanner。
 *
 * | 态 | 含义 | 后续行为 |
 * |---|---|---|
 * | `unknown` | 没测过，或**探测本身失败**（网络错 / 超时 / 5xx） | 下一轮**可以再测** |
 * | `supported` | 实测 `206` + `Content-Range` | 可以走 `header_only`（≤8MB） |
 * | `unsupported` | 实测服务端**忽略** Range（返回 `200` 全量） | 别再浪费请求 |
 *
 * ★★ 二态（boolean）会把 `unknown` 与 `unsupported` 压成同一个 false，
 *     后果是"一次网络抖动 = 永久按不支持处理"——把"我其实还不知道"这个信息丢掉。
 */
export type RangeCapability = 'unknown' | 'supported' | 'unsupported';

/**
 * ★ 目录子树里的一条 —— **短路回放**用（S6-4）。
 *
 * 形状 = `RawEntry` **去掉** `sourceId` / `libraryId` / `rootPath`
 * —— 这三个由**当前扫描上下文**在回放时补上（缓存跨轮次复用，不跨库）。
 *
 * ★ 为什么定义在 repository 层：`scanner/provider.ts` 的回调要用它，
 *   而分层上 **repository 不得反向依赖 scanner**，所以类型往下放（与 `RangeCapability` 同）。
 */
export interface DirReplayEntry {
  relPath: string;
  fileName: string;
  ext: string;
  sizeBytes: number;
  mtimeSec: number | null;
  depth: number;
  suspects: ('sample' | 'trailer' | 'oversize')[];
}

export interface LibraryRow {
  id: number;
  source_id: number;
  name: string;
  root_path: string;
  content_kind:
    | 'movie' | 'series' | 'documentary' | 'anime'
    | 'variety' | 'homevideo' | 'other' | 'mixed';
  scrape_profile: string | null;
  scan_interval_min: number;
  enabled: number;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

/** ★ 视频文件。不是图片资源 —— 图片资源是 AssetRow。 */
export interface MediaFileRow {
  id: number;
  source_id: number | null;
  library_id: number | null;
  rel_path: string;
  file_name: string;
  work_id: number | null;
  episode_id: number | null;
  version_label: string | null;
  is_primary: number;
  size_bytes: number | null;
  duration_sec: number | null;
  width: number | null;
  height: number | null;
  video_codec: string | null;
  audio_codec: string | null;
  hdr_type: string | null;
  audio_channels: number | null;
  audio_layout: string | null;
  bitrate_kbps: number | null;
  subtitle_tracks: string | null;
  container: string | null;
  probe_status: 'pending' | 'ok' | 'failed' | 'skipped';
  probe_error: string | null;
  file_hash: string | null;
  mtime: number | null;
  size_at_scan: number | null;
  missing_since: number | null;
  added_at: number;
  updated_at: number;

  /* ---- 0002_scan.sql 新增（Step 3 扫描系统） ----
     见 docs/SCAN_SYSTEM_DESIGN.md §8.3 */

  /** 原始文件名。★ 永远原样保留（解析失败时用户靠它辨认） */
  raw_name: string | null;
  /** 解析置信度 0–1。< 0.5 → 待确认队列 */
  parse_confidence: number | null;
  /** 归并匹配置信度 0–1。歧义时 0 */
  match_confidence: number | null;
  /** ★ 多音轨 JSON：单值音轨列装不下第二条 */
  audio_tracks: string | null;
  /** full | header | metadata | none */
  probe_depth: 'full' | 'header' | 'metadata' | 'none' | null;
  /** 4k | 1080p | 720p | sd | other */
  resolution_class: '4k' | '1080p' | '720p' | 'sd' | 'other' | null;
  /** remux | bluray | webdl | webrip | hdtv | dvd | unknown */
  source_tag: 'remux' | 'bluray' | 'webdl' | 'webrip' | 'hdtv' | 'dvd' | 'unknown' | null;
  /** remux 靠文件名+码率猜，低置信时 UI 不强显示 */
  source_tag_confidence: number | null;
  /** ★ 用户手选过主版本 → 扫描不再自动改 is_primary */
  primary_locked: number;

  /* ---- 0003_match.sql 新增（S5 Matcher） ----
     见 docs/SCAN_SYSTEM_DESIGN.md §5.0 / §5.4 */

  /** exact | fuzzy | conflict | unknown | manual。NULL = 从未参与匹配 */
  match_state: 'exact' | 'fuzzy' | 'conflict' | 'unknown' | 'manual' | null;
  /** ★ 用户锁。1 = 重新扫描不得改写归属。**注意：work_id IS NULL + 锁 1 是合法的** */
  match_locked: number;
  /** JSON：{ reason, candidates?[] } —— 待确认队列 UI 用 */
  match_note: string | null;

  /* ---- 0004_webdav.sql 新增（S6 WebDAV） ----
     见 docs/WEBDAV_PROVIDER_DESIGN.md §3.5 */

  /** ★ 1 = size 可疑（网盘 getcontentlength 不准）→ 不得据此提名 is_primary、不得据此判变更 */
  size_untrusted: number;
}

// -------------------------------------------------------------------- 组织域

export interface ChannelRow {
  id: string; // TEXT 主键，语义 id：'movie' / 'anime' / 用户自建 slug
  name: string;
  kind: 'system' | 'custom';
  scope: string | null;
  hero: string | null;
  more_label: string | null;
  all_label: string | null;
  theme: 'neutral' | 'deep-space' | 'warm' | 'nature';
  atmosphere: string | null;
  visible: number;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

/**
 * Section（频道内栏目）—— 0007_section.sql 引入
 *
 * ★ 只负责**页面布局组织**：有名称 / 有排序 / 可隐藏 / 可自定义，
 *   **本身不持有作品**（ADR-0005）。作品的聚合仍只由 collection 负责。
 *
 * ★ 归属方向：section 持 `channel_id`（父）。channel 侧由 section 派生，
 *   **不存 sections[]**（避免双份真相）。
 */
export interface SectionRow {
  id: number;
  channel_id: string;
  name: string;
  subtitle: string | null;
  /** system = 不可删 / 不可改名（Service 层守护）；custom = 用户自建 */
  kind: 'system' | 'custom';
  sort_order: number;
  visible: number;
  /** 预留列，恒为 0。本阶段 UI 不读 */
  collapsed: number;
  created_at: number;
  updated_at: number;
}

export interface CollectionRow {
  id: number;
  name: string;
  subtitle: string | null;
  type: 'list' | 'director' | 'quality' | 'theme' | 'awards' | 'ai' | 'franchise';
  source: 'manual' | 'rule' | 'ai' | 'tmdb';
  filter: string | null;
  sort: string | null;
  layout: 'rail' | 'grid' | 'featured' | 'shelf' | 'continue';
  cover_mode: 'collage' | 'custom';
  cover_asset_id: number | null;
  poster_asset_id: number | null;
  backdrop_asset_id: number | null;
  channel_id: string | null;
  /** ★ 0007 新增：挂在哪个栏目下。NULL = **未归类**（正常状态，不是脏数据） */
  section_id: number | null;
  sort_order: number;
  visible: number;
  owner: 'system' | 'user';
  pinned: number;
  generated_at: number | null;
  snapshot_count: number | null;
  tmdb_id: number | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface CollectionItemRow {
  collection_id: number;
  work_id: number;
  sort_order: number;
  note: string | null;
  added_at: number;
}

export interface UserListRow {
  id: number;
  kind: 'favorite' | 'watchlist' | 'watching';
  name: string;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

// -------------------------------------------------------------------- 播放域

/** 当前观看状态。★ 主键是 media_file_id（视频文件），不是 work_id。 */
export interface PlaybackStateRow {
  media_file_id: number;
  work_id: number;
  episode_id: number | null;
  position_sec: number;
  duration_sec: number | null;
  completed: number;
  play_count: number;
  last_played_at: number | null;
  player: string | null;
  confidence: 'exact' | 'estimated' | 'manual';
  updated_at: number;
}

/** 观看事件流（append-only，绝不 upsert）。 */
export interface PlayHistoryRow {
  id: number;
  media_file_id: number | null;
  work_id: number;
  episode_id: number | null;
  started_at: number;
  ended_at: number | null;
  position_from: number;
  position_to: number | null;
  duration_sec: number | null;
  player: string | null;
  completed: number;
  created_at: number;
}
