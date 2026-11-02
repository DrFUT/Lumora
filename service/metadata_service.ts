/**
 * Service · 元数据编排层（Lumora 1.0 · P0-③）
 *
 * ★★ 定位（沿用 `service/scan_service.ts` 的分层纪律）：
 *   `service/tmdb_client.ts`  = 传输 + 投影（零写库）
 *   本文件                    = **编排**：取作品 → 问 TMDB → 消歧 → 落库
 *   `repository/work.ts`      = 落库
 *   ❌ 不碰 UI ／ bridge ／ IPC 契约
 *
 * ★★★ 手动数据保护（1.0 指令 P0-③「已锁定的手动数据不得被后续扫描或自动匹配意外覆盖」）：
 *   落库前逐字段过滤 `locked_fields`；已锁定字段**一个都不写**。
 *   `scrape_state === 'confirmed'` ⇒ **整行跳过**（用户的确认状态优先于自动匹配）。
 *
 * ★ 「其他」频道纪律（1.0 指令 P0-③）：`kind === 'other'` ／ `'homevideo'`
 *   ⇒ **不执行** TMDB 自动匹配，直接返回 `ignored`。
 */

import type { Db } from '../repository/db.ts';
import { now, tx } from '../repository/db.ts';
import { getWork, updateWork, findWorkByTmdbId } from '../repository/work.ts';
import type { WorkRow } from '../repository/types.ts';
import { insertAsset, findAssetBySource, linkWorkAsset, setPrimaryWorkAsset, changeRefCount, getAsset } from '../repository/asset.ts';
import { TmdbClient, TmdbError } from './tmdb_client.ts';
import { refreshPresentation } from './presentation_service.ts';
import type { TmdbCandidate, TmdbConfig, TmdbProvider } from './tmdb_client.ts';

/**
 * ★★ G-A-1（HY4 2026-10-10 第 18 轮裁定 §C）：**机器可判别**的结果分类。
 *
 * ★ 为什么另设一个字段，而不是改 `MatchStatus`：
 *   `MatchStatus` 的取值（`matched/conflict/failed/locked/ignored`）已被既有断言钉死
 *   （`tools/tmdb_metadata_check.mjs` 46 条）⇒ **只增不删**：`status` 保持既有语义，
 *   `outcome` 承载「UI 必须能区分」的**细粒度**分类。
 *
 * ★ UI 四类判别映射（裁定 §C）：
 *   `not_found`       → 「未找到作品」
 *   `auth_failed`     → 「凭据无效」（⛔ **不得**伪装成「没有匹配结果」）
 *   `network_failed`  → 「网络失败」
 *   `conflict`        → 「需要人工消歧」
 *
 * ⛔ 底层 `TmdbClient` **继续抛** `TmdbError`（可诊断、带 `kind`/`status`），
 *    ⛔ 本层**不静默吞错** —— 只做「转换」，并把原始诊断信息保留在 `reason` 里。
 */
export type MatchOutcome =
  | 'matched'          /** 已匹配并落库 */
  | 'locked'           /** `confirmed` / `ignored` ⇒ 整行跳过（用户表态优先） */
  | 'skipped_kind'     /** `other` / `homevideo` ⇒ 不发起请求 */
  | 'no_key'           /** 未配置 API Key ⇒ 降级（⛔ 不改状态） */
  | 'cloud_not_configured' /** Cloud 地址/会话未配置 ⇒ 降级（⛔ 不改状态） */
  | 'auth_failed'      /** 401 / 403 ⇒ **凭据无效**（⛔ 与「无结果」严格区分） */
  | 'network_failed'   /** 网络层失败（含超时） */
  | 'server_failed'    /** 其它 HTTP 异常 / 响应结构不符 */
  | 'not_found'        /** 请求成功但**确实没有**匹配结果 */
  | 'conflict';        /** 多个候选且无法自动消歧 ⇒ 需人工 */

/** ★ 凭据/网络/服务端三类 = 「**未确定**」⇒ ⛔ 不得据此改写 `scrape_state` */
export function isIndeterminate(o: MatchOutcome): boolean {
  return o === 'no_key' || o === 'cloud_not_configured' || o === 'auth_failed' || o === 'network_failed' || o === 'server_failed';
}

/**
 * ★★ 判定「是否为 `work.tmdb_id` 的**唯一约束**冲突」（HY4 2026-10-10 第 19 轮裁定 §一）。
 *
 * ⛔⛔ **不得把普通数据库异常一律伪装成 `conflict`** —— 只认两种精确形态：
 *   ① `UNIQUE constraint failed: work.tmdb_id`（SQLite 默认形态）
 *   ② `UNIQUE constraint failed: index 'idx_work_tmdb'`（带索引名的形态）
 * 其它任何错误（`NOT NULL` / `FOREIGN KEY` / `no such table` / `SQLITE_BUSY` / …）
 * 一律返回 `false` ⇒ 由上层**原样上抛**（⛔ 不吞、⛔ 不改写语义）。
 */
export function isTmdbUniqueViolation(e: unknown): boolean {
  const msg = String((e as { message?: unknown } | null)?.message ?? '');
  return /UNIQUE\s+constraint\s+failed:\s*(work\.tmdb_id|index\s+'?idx_work_tmdb'?)/i.test(msg);
}

/** 落库时**允许被自动写入**的字段（★ 白名单） */
export const AUTO_WRITABLE_FIELDS = [
  'title', 'year', 'original_title', 'release_date', 'overview',
  'runtime_min', 'rating', 'vote_count', 'tmdb_id',
] as const;

export type AutoWritableField = (typeof AUTO_WRITABLE_FIELDS)[number];

/** ★ 不需要 TMDB 自动匹配的 kind（用户自组织视频） */
export const NO_AUTO_SCRAPE_KINDS = new Set<WorkRow['kind']>(['other', 'homevideo']);

export type MatchStatus = 'matched' | 'conflict' | 'failed' | 'locked' | 'ignored';

/**
 * ★ 客户端入参：可传**已构造好的客户端**（桩/测试注入），或只传配置（真实联网）。
 *   ⛔ 本文件不内置任何 API Key。
 */
export type TmdbClientLike = TmdbProvider | TmdbConfig;

function resolveClient(c: TmdbClientLike): TmdbProvider {
  return c instanceof TmdbClient || typeof (c as TmdbProvider).searchMovie === 'function'
    ? c as TmdbProvider : new TmdbClient(c as TmdbConfig);
}

export interface MetadataMatchResult {
  workId: number;
  status: MatchStatus;
  /** ★★ G-A-1：机器可判别的结果分类（UI 据此区分四类结局） */
  outcome: MatchOutcome;
  strategy: string;
  confidence: number;
  tmdbId: number | null;
  /** conflict 时的候选作品 id（供 UI 二选一） */
  candidates: number[];
  candidateDetails?: TmdbCandidate[];
  reason: string | null;
  /**
   * ★ G-A-1：底层 `TmdbError.kind`（`no_api_key` / `http_error` / `network_error` / `bad_response`）
   *   —— ⛔ **不静默吞错**：诊断信息随结果一起返回（⛔ 不含 API Key）。
   */
  errorKind: string | null;
  /** ★ HTTP 状态码（仅 `http_error` 时非 null） */
  errorStatus: number | null;
  errorRetryAfterMs?: number;
  /** 实际写入的字段（★ 已排除 locked） */
  writtenFields: string[];
}

/** `locked_fields` 列（JSON string | null）→ Set */
export function parseLocked(raw: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!raw) return out;
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) for (const it of v) if (typeof it === 'string') out.add(it);
  } catch { /* 非 JSON ⇒ 视为未锁定 */ }
  return out;
}

/** Set → JSON string（稳定排序，避免无意义 diff） */
export function serializeLocked(s: ReadonlySet<string>): string {
  return JSON.stringify([...s].sort());
}

/**
 * ★ 匹配单个作品并落库。
 *
 * @param db   数据库句柄
 * @param workId 作品 id
 * @param cfg  TMDB 配置（apiKey 等）
 * @returns 匹配结果（含实际写入字段）
 *
 * ⛔ 遇 `scrape_state === 'confirmed'` 或字段被锁 ⇒ **不写任何字段**，原样返回。
 */
export async function matchWork(
  db: Db,
  workId: number,
  c: TmdbClientLike,
): Promise<MetadataMatchResult> {
  const row = getWork(db, workId);
  if (!row) throw new Error(`matchWork: work#${workId} 不存在`);

  const locked = parseLocked(row.locked_fields);

  /* ---- ① 用户已确认 ⇒ 整行跳过 ---- */
  if (row.scrape_state === 'confirmed' || row.scrape_state === 'ignored') {
    return {
      workId,
      status: row.scrape_state === 'confirmed' ? 'locked' : 'ignored',
      outcome: 'locked',
      strategy: 'manual',
      confidence: 1,
      tmdbId: row.tmdb_id,
      candidates: [],
      reason: `scrape_state='${row.scrape_state}' ⇒ 跳过自动匹配`,
      errorKind: null,
      errorStatus: null,
      writtenFields: [],
    };
  }

  /* ---- ② 「其他」/「家庭影像」⇒ 不强制刮削 ---- */
  if (NO_AUTO_SCRAPE_KINDS.has(row.kind)) {
    return {
      workId,
      status: 'ignored',
      outcome: 'skipped_kind',
      strategy: 'manual',
      confidence: 0,
      tmdbId: row.tmdb_id,
      candidates: [],
      reason: `kind='${row.kind}' 属用户自组织视频 ⇒ 不执行 TMDB 自动匹配`,
      errorKind: null,
      errorStatus: null,
      writtenFields: [],
    };
  }

  /* ---- ③ 未配置 Key ⇒ 降级（⛔ 不抛、不改状态） ---- */
  const client = resolveClient(c);
  if (!client.isConfigured()) {
    const unavailable = client.source === 'cloud' ? 'cloud_not_configured' : 'no_key';
    return {
      workId,
      status: 'failed',
      outcome: unavailable,
      strategy: 'manual',
      confidence: 0,
      tmdbId: row.tmdb_id,
      candidates: [],
      reason: '未配置 TMDB API Key ⇒ 跳过（不写入、不置 failed）',
      errorKind: client.source === 'cloud' ? 'provider_not_configured' : 'no_api_key',
      errorStatus: null,
      writtenFields: [],
    };
  }

  /* ---- ④ 搜索 + 消歧 ---- */
  const isTv = row.kind === 'series' || row.kind === 'anime' || row.kind === 'variety';
  let results: TmdbCandidate[];
  try {
    results = isTv ? await client.searchTv(row.title, row.year)
                   : await client.searchMovie(row.title, row.year);
  } catch (e) {
    /* ★★ G-A-1：把底层 `TmdbError` 转成**结构化业务结果**（⛔ 不抛出、⛔ 不崩溃）。
       ⛔ **不静默吞错**：`kind` / `status` / 原始消息随结果返回，供 UI 与日志诊断。
       ⛔ **不伪装**：凭据无效 ≠ 没有匹配结果（这是裁定 §C 的核心要求）。 */
    const te = e instanceof TmdbError ? e : null;
    const status = te?.status ?? null;
    let outcome: MatchOutcome;
    if (te?.kind === 'no_api_key') outcome = 'no_key';
    else if (te?.kind === 'provider_not_configured') outcome = 'cloud_not_configured';
    else if (te?.kind === 'network_error') outcome = 'network_failed';
    else if (te?.kind === 'http_error' && (status === 401 || status === 403)) outcome = 'auth_failed';
    else outcome = 'server_failed';
    return {
      workId,
      status: 'failed',
      outcome,
      strategy: 'manual',
      confidence: 0,
      tmdbId: row.tmdb_id,
      candidates: [],
      reason: `TMDB 请求失败（${outcome}）：${(e as Error)?.message || '未知错误'}`,
      errorKind: te?.kind ?? 'unknown',
      errorStatus: status,
      errorRetryAfterMs: te?.retryAfterMs,
      writtenFields: [],
    };
  }

  // A no-result/ambiguous response must not undo a confirmation made while awaiting TMDB.
  const latest = getWork(db, workId);
  if (!latest || latest.deleted_at != null) throw new Error('作品不存在');
  if (latest.scrape_state === 'confirmed' || latest.scrape_state === 'ignored') return matchWork(db, workId, c);
  if (latest.title !== row.title || latest.year !== row.year || latest.tmdb_id !== row.tmdb_id ||
      latest.locked_fields !== row.locked_fields || latest.scrape_state !== row.scrape_state ||
      latest.updated_at !== row.updated_at) throw new Error('作品在匹配期间发生变化，请重试');

  const title = String(row.title || '').trim().toLowerCase();
  const exact = results.filter((r) => [r.title, r.originalTitle].some(t => String(t || '').trim().toLowerCase() === title));
  const pool = exact.length > 0 ? exact : results;

  /* ★ 提取为 `const` 局部变量：属性访问（`row.year`）的 narrowing **在回调闭包内不保留**，
     而 `-` 运算不接受 `number | null` ⇒ 必须先落在局部 `const` 上。 */
  const rowYear: number | null = row.year;
  const byYear = (rowYear != null) ? pool.filter((r) => r.year === rowYear) : [];
  const near = (rowYear != null) ? pool.filter((r) => r.year != null && Math.abs(r.year - rowYear) <= 1) : [];

  let picked: TmdbCandidate | null = null;
  let strategy = 'create_new';
  let confidence = 0;

  if (byYear.length === 1) {
    picked = byYear[0]; strategy = 'title_year'; confidence = 1;
  } else if (byYear.length > 1) {
    strategy = 'ambiguous'; confidence = 0.4;
  } else if (pool.length === 1) {
    picked = pool[0]; strategy = 'title_only'; confidence = 0.9;
  } else if (near.length === 1) {
    picked = near[0]; strategy = 'year_near'; confidence = 0.8;
  } else if (pool.length > 1) {
    strategy = 'ambiguous'; confidence = 0.4;
  }

  if (picked && (exact.length === 0 || (rowYear != null && picked.year != null && Math.abs(picked.year - rowYear) > 1))) {
    picked = null; strategy = 'ambiguous'; confidence = 0.4;
  }

  if (!picked) {
    /* ★ 无命中 / 无法消歧 ⇒ 记状态但**不清空**既有绑定（沿用 `applyMatch` 铁律 2）
       ⚠ `scrape_state` 只有 `pending|matched|confirmed|failed|ignored` 五态
         ⇒ `conflict` **无处安放** ⇒ 落 `failed` 并把候选写进 `match_note`
         （与 `applyMatch` 的 `match_state='conflict'` 是**两套字段**，⛔ 不混用） */
    const status: MatchStatus = (strategy === 'ambiguous') ? 'conflict' : 'failed';
    updateWork(db, workId, {
      scrape_state: 'failed',
      scraped_at: now(),
    });
    return {
      workId,
      status,
      outcome: status === 'conflict' ? 'conflict' : 'not_found',
      strategy,
      confidence,
      tmdbId: null,
      candidates: pool.slice(0, 20).map((r) => r.tmdbId),
      candidateDetails: pool.slice(0, 20),
      reason: status === 'conflict' ? '多个候选且无法消歧 ⇒ 待复核' : '无匹配结果',
      errorKind: null,
      errorStatus: null,
      writtenFields: [],
    };
  }

  return applyTmdbSelection(db, workId, client, picked.tmdbId, false, strategy, confidence);
}

/**
 * ★ 用户确认绑定 → 置 `scrape_state='confirmed'`（★ 此后自动匹配**不再**改写本行）。
 *
 * ⛔ 本函数**不写**任何元数据字段（只改状态与时间戳）—— 用户确认的是"当前值已是想要的"。
 */
export function confirmWorkMetadata(db: Db, workId: number): boolean {
  const row = getWork(db, workId);
  if (!row) return false;
  /* ⛔ 不传 `updated_at`：由 `repository/work.ts:69` `updateWork()` **内部自动补**，
     且 `WorkInput` 不含该键（传了会 TS2353）。 */
  return updateWork(db, workId, {
    scrape_state: 'confirmed',
    scraped_at: now(),
  });
}

/** ★ 解锁 → 交还给自动匹配（状态清空 ⇒ 下轮重新判定） */
export function unlockWorkMetadata(db: Db, workId: number): boolean {
  const row = getWork(db, workId);
  if (!row) return false;
  return updateWork(db, workId, {
    scrape_state: 'pending',
    scraped_at: null,
  });
}

/**
 * ★ 锁定指定字段（★ 手动数据保护的核心入口）。
 *
 * @param fields 要保护的字段名（取值 ∈ `AUTO_WRITABLE_FIELDS`；其余字段**忽略**，不写库）
 * @returns 合并后写入的 locked 字段全集
 */
export function lockWorkFields(db: Db, workId: number, fields: readonly string[]): string[] {
  const row = getWork(db, workId);
  if (!row) throw new Error(`lockWorkFields: work#${workId} 不存在`);
  const locked = parseLocked(row.locked_fields);
  for (const f of fields) {
    if ((AUTO_WRITABLE_FIELDS as readonly string[]).includes(f)) locked.add(f);
  }
  const next = serializeLocked(locked);
  updateWork(db, workId, { locked_fields: next });
  return [...locked].sort();
}

/** 待复核队列（模糊 / 冲突 / 失败） */
export interface ReviewItem {
  workId: number;
  title: string;
  year: number | null;
  scrapeState: WorkRow['scrape_state'];
  lockedFields: string[];
}

/**
 * 列出待复核作品。
 *
 * ★ 口径：只列 `pending` ／ `failed` ／ `matched`（未 confirm 的不算终态）。
 *   ⛔ `confirmed` ／ `ignored` **不进队列** —— 用户已明确表态。
 */
export function listWorkReviewQueue(db: Db, limit = 200): ReviewItem[] {
  const rows = db
    .prepare(
      `SELECT id, title, year, scrape_state, locked_fields FROM work
        WHERE deleted_at IS NULL
          AND scrape_state IN ('pending','failed','matched')
        ORDER BY
          CASE scrape_state WHEN 'failed' THEN 0 WHEN 'matched' THEN 1 ELSE 2 END,
          id
        LIMIT ?`,
    )
    .all(limit) as unknown as {
      id: number; title: string; year: number | null;
      scrape_state: WorkRow['scrape_state']; locked_fields: string | null;
    }[];

  return rows.map((r) => ({
    workId: r.id,
    title: r.title,
    year: r.year,
    scrapeState: r.scrape_state,
    lockedFields: [...parseLocked(r.locked_fields)].sort(),
  }));
}


/** Read-only candidate search; manual confirmation must fetch authoritative details again. */
export async function searchWorkMetadata(db: Db, workId: number, c: TmdbClientLike, query?: string) {
  const row = getWork(db, workId);
  if (!row || row.deleted_at != null) throw new Error('作品不存在');
  if (NO_AUTO_SCRAPE_KINDS.has(row.kind)) throw new Error('此类作品不使用 TMDB');
  const client = resolveClient(c);
  const title = query?.trim() || row.title;
  if (title.length > 200) throw new Error('搜索标题过长');
  return (isTvWork(row) ? await client.searchTv(title, query ? null : row.year)
    : await client.searchMovie(title, query ? null : row.year)).slice(0, 20);
}

function isTvWork(row: WorkRow): boolean {
  return row.kind === 'series' || row.kind === 'anime' || row.kind === 'variety';
}

/** All required remote reads succeed before a single atomic metadata/artwork commit. */
export async function applyTmdbSelection(db: Db, workId: number, c: TmdbClientLike, tmdbId: number,
  manual = true, strategy = 'manual', confidence = 1): Promise<MetadataMatchResult> {
  const client = resolveClient(c);
  let row = getWork(db, workId);
  if (!row || row.deleted_at != null) throw new Error('作品不存在');
  if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) throw new Error('TMDB ID 不合法');
  if (NO_AUTO_SCRAPE_KINDS.has(row.kind)) throw new Error('此类作品不使用 TMDB');
  const skip = (): MetadataMatchResult => ({workId, status: 'locked', outcome: 'locked', strategy,
    confidence: 1, tmdbId: row!.tmdb_id, candidates: [], reason: '已确认或锁定的绑定保持不变',
    errorKind: null, errorStatus: null, writtenFields: []});
  if (row.scrape_state === 'confirmed' || row.scrape_state === 'ignored' ||
      (parseLocked(row.locked_fields).has('tmdb_id') && row.tmdb_id !== tmdbId)) return skip();
  let picked: TmdbCandidate;
  try {
    const detail = isTvWork(row) ? await client.tvDetails(tmdbId) : await client.movieDetails(tmdbId);
    if (!detail || detail.tmdbId !== tmdbId) throw new TmdbError('bad_response', 'TMDB 详情与所选作品不一致');
    const images = await client.images(isTvWork(row) ? 'tv' : 'movie', tmdbId);
    picked = { ...detail, posterPath: detail.posterPath || images.posters[0] || null,
      backdropPath: detail.backdropPath || images.backdrops[0] || null };
  } catch (e) {
    const te = e instanceof TmdbError ? e : null;
    const outcome: MatchOutcome = te?.kind === 'no_api_key' ? 'no_key' : te?.kind === 'provider_not_configured' ? 'cloud_not_configured' : te?.kind === 'network_error'
      ? 'network_failed' : te?.status === 401 || te?.status === 403 ? 'auth_failed' : 'server_failed';
    return {workId, status: 'failed', outcome, strategy, confidence: 0, tmdbId: row.tmdb_id,
      candidates: [], reason: te?.message || 'TMDB 详情读取失败', errorKind: te?.kind || 'unknown',
      errorStatus: te?.status ?? null, errorRetryAfterMs: te?.retryAfterMs, writtenFields: []};
  }
  // Refresh after awaiting the network so concurrent manual changes stay protected.
  row = getWork(db, workId);
  if (!row || row.deleted_at != null) throw new Error('作品不存在');
  const locked = parseLocked(row.locked_fields);
  if (row.scrape_state === 'confirmed' || row.scrape_state === 'ignored' ||
      (locked.has('tmdb_id') && row.tmdb_id !== tmdbId)) return skip();
  /* ---- ⑤-a ★★ `tmdb_id` 唯一约束**前置检查**（裁定 §一 ①／②／③） ----
     ① 先确认该 id 是否已被**另一条** `work` 占用；
     ② `holder.id === workId`（同一作品重复匹配同一 id）⇒ **幂等**：继续走正常落库
        （字段值相同 ⇒ 结果仍为 `matched`，⛔ 不误报 conflict）；
     ③ `holder` 是**别的作品** ⇒ 返回结构化 `conflict`，⛔ **零写入**（除状态位）。 */
  const holder = findWorkByTmdbId(db, picked.tmdbId);
  if (holder && holder.id !== workId) {
    /* ★ 与既有 `ambiguous` 同形：只写状态位，⛔ 不写任何元数据字段 ⇒ ⛔ 无部分写入 */
    updateWork(db, workId, { scrape_state: 'failed', scraped_at: now() });
    return {
      workId,
      status: 'conflict',
      outcome: 'conflict',
      strategy: 'tmdb_id_taken',
      confidence: 0,
      tmdbId: row.tmdb_id,
      candidates: [picked.tmdbId],
      reason: `TMDB #${picked.tmdbId} 已被作品 #${holder.id}（${holder.title}）占用 ⇒ 需人工消歧`
        + '（⛔ 未写入元数据、⛔ 未覆盖既有绑定）',
      errorKind: null,
      errorStatus: null,
      writtenFields: [],
    };
  }

  /* ---- ⑤ 落库（★ 逐字段排除 locked；`updated_at` 由 `updateWork` 自动补） ---- */
  const patch: Partial<Record<AutoWritableField, string | number | null>> = {};
  const written: string[] = [];
  const candidate: Record<AutoWritableField, string | number | null> = {
    title: picked.title,
    year: picked.year,
    original_title: picked.originalTitle,
    release_date: picked.releaseDate,
    overview: picked.overview,
    runtime_min: picked.runtimeMin,
    rating: picked.voteAverage,
    vote_count: picked.voteCount,
    tmdb_id: picked.tmdbId,
  };
  for (const f of AUTO_WRITABLE_FIELDS) {
    if (locked.has(f)) continue;       // ★ 用户锁定的字段 ⇒ 不写
    patch[f] = candidate[f];
    written.push(f);
  }
  /* ---- ⑤-b ★★ 并发竞态兜底（裁定 §一 ④／⑤） ----
     前置检查通过（当时无人占用）⇒ 但在**写入那一刻**被另一进程/连接抢占
     ⇒ `updateWork` 抛 UNIQUE。此处**只在精确命中** `work.tmdb_id` 时归一为 `conflict`；
     ⛔ 其它任何 DB 异常**原样上抛**（⛔ 不吞、⛔ 不伪装）。
     ★ 单条 `UPDATE` 语句 ⇒ **原子**：抛错即整句回滚 ⇒ ⛔ 不存在部分写入。 */
  try {
    tx(db, () => {
      const current = getWork(db, workId);
      if (!current || current.deleted_at != null || current.scrape_state !== row.scrape_state ||
        current.locked_fields !== row.locked_fields || current.tmdb_id !== row.tmdb_id ||
        current.updated_at !== row.updated_at || current.poster_asset_id !== row.poster_asset_id ||
        current.backdrop_asset_id !== row.backdrop_asset_id) throw new Error('作品在匹配期间发生变化，请重试');
      updateWork(db, workId, { ...patch, scrape_state: manual ? 'confirmed' : 'matched', scraped_at: now() } as never);
      // A previous binding's title logo must never label a newly selected work.
      if (row.tmdb_id !== picked.tmdbId && row.logo_asset_id &&
        !locked.has('logo') && !locked.has('logo_asset_id') && getAsset(db,row.logo_asset_id)?.origin==='tmdb') {
        updateWork(db,workId,{logo_asset_id:null});
        db.prepare("UPDATE work_asset SET is_primary=0 WHERE work_id=? AND role='logo'").run(workId);
      }
      for (const role of ['poster', 'backdrop'] as const) {
        const field = role + '_asset_id';
        if (locked.has(field) || locked.has(role) || locked.has('tmdb_id')) continue;
        const path = role === 'poster' ? picked.posterPath : picked.backdropPath;
        const url = client.imageUrl(path, role === 'poster' ? 'w500' : 'w1280');
        if (!url) continue;
        const previousId = role === 'poster' ? row.poster_asset_id : row.backdrop_asset_id;
        // Preserve manually chosen/local artwork.
        if (previousId && getAsset(db, previousId)?.origin !== 'tmdb') continue;
        const sourceHash = role + ':' + path;
        const assetId = findAssetBySource(db, 'tmdb', sourceHash)?.id ?? insertAsset(db, {
          kind: role, origin: 'tmdb', remote_url: url, source_hash: sourceHash,
        });
        const linked = db.prepare('SELECT 1 FROM work_asset WHERE work_id = ? AND asset_id = ?').get(workId, assetId);
        linkWorkAsset(db, { work_id: workId, asset_id: assetId, role, origin: 'tmdb' });
        setPrimaryWorkAsset(db, workId, assetId, role);
        if (!linked) {
          changeRefCount(db, assetId, 1);
          // Old work_asset links still reference their assets; keep their reference counts.
        }
        written.push(field);
      }
    });
  } catch (e) {
    if (!isTmdbUniqueViolation(e)) throw e;          // ⛔ 普通异常 ⇒ 上抛，不伪装
    const owner = findWorkByTmdbId(db, picked.tmdbId);
    updateWork(db, workId, { scrape_state: 'failed', scraped_at: now() });
    return {
      workId,
      status: 'conflict',
      outcome: 'conflict',
      strategy: 'tmdb_id_taken',
      confidence: 0,
      tmdbId: row.tmdb_id,
      candidates: [picked.tmdbId],
      reason: `TMDB #${picked.tmdbId} 在写入时已被其它作品占用`
        + (owner ? `（现占用者 #${owner.id}）` : '')
        + ' ⇒ 需人工消歧（⛔ 本次写入已整句回滚，⛔ 未覆盖既有绑定）',
      errorKind: null,
      errorStatus: null,
      writtenFields: [],
    };
  }

  // Presentation is supplementary: a failed enrichment never rolls back a successful match.
  try { await refreshPresentation(db,workId,client); } catch { /* Cached/local details remain usable. */ }

  return {
    workId,
    status: 'matched',
    outcome: 'matched',
    strategy,
    confidence,
    tmdbId: picked.tmdbId,
    candidates: [],
    reason: null,
    errorKind: null,
    errorStatus: null,
    writtenFields: written,
  };
}
