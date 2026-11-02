/**
 * Service · TMDB 客户端（Lumora 1.0 · P0-③ 元数据的**非 UI**服务链路）
 *
 * ★★ 本文件的定位（沿用 `service/scan_service.ts` 的编排层纪律）：
 *   ✅ 只做：HTTP 请求 ＋ 响应字段投影（纯数据出，纯数据入）
 *   ❌ 不做：任何写库、任何 UI、任何 bridge、任何 IPC 契约改动
 *   ⇒ 落库动作全部交给 `repository/**`（本链路用 `repository/work.ts`）
 *
 * ★★★ 凭据纪律（1.0 指令 P0-①「凭据不得泄露到代码、日志或公开提交记录」）：
 *   - `apiKey` 由**调用方注入**（来自设置/凭据管理器），⛔ 本文件不内置、不落库
 *   - 错误信息中 ⛔ 绝不回显 `apiKey`；仅回显 HTTP 状态与安全的固定错误文案
 *   - 请求失败时抛出 `TmdbError`，其 `message` 已做脱敏
 *
 * ★ 远程源纪律（沿用 `scanner/provider.ts` 的「能力 ≠ 策略」）：
 *   - 本客户端可被注入 `fetchImpl` ⇒ 单测/桩环境**零联网**
 *   - 真实联网仅在持有有效 API Key 且上层显式调用时发生
 */

import { tmdbFetch } from './tmdb_transport.ts';
import type { Presentation } from '../repository/presentation.ts';

/** 最小可注入的 fetch 形状（★ 只依赖 `ok` / `status` / `json` / `text`） */
export interface FetchLike {
  (url: string, init?: unknown): Promise<{
    ok: boolean;
    status: number;
    headers?: { get(name: string): string | null };
    json(): Promise<unknown>;
    text(): Promise<string>;
  }>;
}

export interface TmdbConfig {
  /** ★ 由调用方注入；⛔ 不硬编码、不落库、不进日志 */
  apiKey: string;
  /** 默认 `zh-CN`（契约/UI 文案口径一致） */
  language?: string;
  /** API 根，默认 `https://api.themoviedb.org/3` */
  baseUrl?: string;
  /** 图片根，默认 `https://image.tmdb.org/t/p` */
  imageBaseUrl?: string;
  /** 单次请求超时（ms），默认 15000 */
  timeoutMs?: number;
  /** ★ 依赖注入（桩测试用）；缺省取全局 `fetch` */
  fetchImpl?: FetchLike;
}

/** 归一化后的 TMDB 候选（★ 与 UI 无关的纯数据） */
export interface TmdbCandidate {
  tmdbId: number;
  title: string;
  originalTitle: string | null;
  year: number | null;
  releaseDate: string | null;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  voteAverage: number | null;
  voteCount: number | null;
  /** 电影/纪录片才有；剧集为 null（剧集取 `episode_run_time`） */
  runtimeMin: number | null;
  genres: string[];
}

export type TmdbKind = 'movie' | 'tv';

/** Shared metadata transport contract implemented by local and Cloud providers. */
export interface TmdbProvider {
  readonly source: 'local' | 'cloud';
  isConfigured(): boolean;
  imageUrl(path: string | null, size?: string): string | null;
  searchMovie(title: string, year?: number | null): Promise<TmdbCandidate[]>;
  searchTv(title: string, year?: number | null): Promise<TmdbCandidate[]>;
  movieDetails(tmdbId: number): Promise<TmdbCandidate | null>;
  tvDetails(tmdbId: number): Promise<TmdbCandidate | null>;
  catalog(path: string, append?: string, language?: string): Promise<any>;
  images(kind: TmdbKind, tmdbId: number): Promise<{ posters: string[]; backdrops: string[] }>;
  presentation(kind: TmdbKind, tmdbId: number, seasons?: number[], supplied?: any): Promise<Presentation>;
}

export type TmdbErrorKind =
  | 'no_api_key'      /** 未配置 / 空 Key ⇒ 降级，不抛 */
  | 'provider_not_configured' /** Cloud 地址或服务端能力未配置 */
  | 'http_error'      /** 非 2xx（含 401 权限 / 429 限流） */
  | 'network_error'   /** 网络层失败 */
  | 'bad_response';   /** 结构不符合预期 */

export class TmdbError extends Error {
  readonly kind: TmdbErrorKind;
  readonly status: number | null;
  readonly retryAfterMs?: number;
  constructor(kind: TmdbErrorKind, message: string, status: number | null = null, retryAfterMs?: number) {
    super(message);
    this.name = 'TmdbError';
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Explicit unavailable state used by provider selection; it never performs a request. */
export class UnavailableTmdbProvider implements TmdbProvider {
  readonly source: 'local' | 'cloud';
  private readonly message: string;

  constructor(source: 'local' | 'cloud') {
    this.source = source;
    this.message = source === 'cloud' ? 'Cloud TMDB 尚未配置或未登录' : '未配置 TMDB API Key';
  }

  isConfigured(): boolean { return false; }
  imageUrl(): string | null { return null; }
  private fail(): never { throw new TmdbError('provider_not_configured', this.message); }
  searchMovie(): Promise<TmdbCandidate[]> { return Promise.reject(this.fail()); }
  searchTv(): Promise<TmdbCandidate[]> { return Promise.reject(this.fail()); }
  movieDetails(): Promise<TmdbCandidate | null> { return Promise.reject(this.fail()); }
  tvDetails(): Promise<TmdbCandidate | null> { return Promise.reject(this.fail()); }
  catalog(): Promise<any> { return Promise.reject(this.fail()); }
  images(): Promise<{ posters: string[]; backdrops: string[] }> { return Promise.reject(this.fail()); }
  presentation(): Promise<Presentation> { return Promise.reject(this.fail()); }
}

const DEFAULTS = {
  baseUrl: 'https://api.themoviedb.org/3',
  imageBaseUrl: 'https://image.tmdb.org/t/p',
  language: 'zh-CN',
  timeoutMs: 15_000,
};

function asString(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function asNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const it of v) {
    if (typeof it === 'string' && it.length > 0) out.push(it);
    else if (it && typeof it === 'object' && typeof (it as { name?: unknown }).name === 'string') {
      out.push((it as { name: string }).name);
    }
  }
  return out;
}

/** TMDB raw presentation DTO -> the shared local presentation shape. */
export function projectPresentation(
  raw: unknown,
  imageUrl: (path: string | null, size: string) => string | null,
): Presentation {
  const o = raw && typeof raw === 'object' ? raw as Record<string, any> : {};
  const list = (v: unknown): any[] => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
  const image = (path: unknown, size: string) => imageUrl(asString(path), size);
  const logos = list(o.images?.logos).filter(x => asString(x.file_path)).sort((a, b) => {
    const rank = (x: any) => x.iso_639_1 === 'zh' ? 0 : x.iso_639_1 === 'en' ? 1 : 2;
    return rank(a) - rank(b) || (b.width || 0) - (a.width || 0);
  });
  return {
    logo: image(logos[0]?.file_path, 'original'),
    cast: list(o.credits?.cast).sort((a, b) => (a.order || 0) - (b.order || 0)).slice(0, 20).map(p => ({
      tmdbId: Number.isSafeInteger(p.id) && p.id > 0 ? p.id : undefined,
      name: asString(p.name) || '', character: asString(p.character) || '', profile: image(p.profile_path, 'w185'),
    })).filter(p => p.name),
    stills: list(o.images?.backdrops).sort((a, b) => (b.width || 0) - (a.width || 0)).slice(0, 12)
      .map(p => image(p.file_path, 'original')).filter((s): s is string => Boolean(s)),
    related: [],
    seasons: list(o.seasons).filter(s => Number.isInteger(s.season_number))
      .map(s => ({ number: s.season_number, name: asString(s.name) || `第 ${s.season_number} 季` })),
    episodes: [],
  };
}

/** 从 `YYYY-MM-DD` / `YYYY` 取年份；取不到返回 null */
export function yearOf(releaseDate: unknown): number | null {
  const s = asString(releaseDate);
  if (!s) return null;
  const m = /^(\d{4})/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  return Number.isFinite(y) ? y : null;
}

/**
 * ★ TMDB 客户端（最小实现：搜索 + 详情 + 图片 URL）
 *
 * ⚠ 所有请求都**带 `api_key` 查询参数** —— 这是 TMDB v3 的标准做法；
 *    ⛔ 因此**绝不能**把 `url` 原样写进日志（会泄露 Key）。
 */
export class TmdbClient implements TmdbProvider {
  readonly source = 'local' as const;
  private readonly cfg: Required<Pick<TmdbConfig, 'apiKey' | 'language' | 'baseUrl' | 'imageBaseUrl' | 'timeoutMs'>>;
  private readonly fetchImpl: FetchLike;

  constructor(cfg: TmdbConfig) {
    this.cfg = {
      apiKey: cfg.apiKey ?? '',
      language: cfg.language ?? 'zh-CN',
      baseUrl: cfg.baseUrl ?? DEFAULTS.baseUrl,
      imageBaseUrl: cfg.imageBaseUrl ?? DEFAULTS.imageBaseUrl,
      timeoutMs: cfg.timeoutMs ?? DEFAULTS.timeoutMs,
    };
    const f = cfg.fetchImpl ?? tmdbFetch();
    if (typeof f !== 'function') throw new TmdbError('network_error', '缺少可用的 fetch 实现');
    this.fetchImpl = f;
  }

  /** 是否已配置 Key（★ 未配置 ⇒ 上层应**降级**，⛔ 不抛） */
  hasApiKey(): boolean {
    return this.cfg.apiKey.trim().length > 0;
  }

  isConfigured(): boolean {
    return this.hasApiKey();
  }

  /** 图片完整 URL；`path` 为空返回 null */
  imageUrl(path: string | null, size = 'w500'): string | null {
    if (!path) return null;
    const base = this.cfg.imageBaseUrl.replace(/\/+$/, '');
    return `${base}/${size}/${path.replace(/^\/+/, '')}`;
  }

  /** ★ 搜索电影（找不到返回空数组，⛔ 不用 null 表示"没有"） */
  async searchMovie(title: string, year?: number | null): Promise<TmdbCandidate[]> {
    return this.search('movie', title, year);
  }

  /** ★ 搜索剧集 */
  async searchTv(title: string, year?: number | null): Promise<TmdbCandidate[]> {
    return this.search('tv', title, year);
  }

  private async search(
    kind: 'movie' | 'tv',
    title: string,
    year?: number | null,
  ): Promise<TmdbCandidate[]> {
    if (!this.hasApiKey()) throw new TmdbError('no_api_key', '未配置 TMDB API Key');
    const q = String(title || '').trim();
    if (!q) return [];

    const url = new URL(`${this.cfg.baseUrl.replace(/\/+$/, '')}/search/${kind}`);
    url.searchParams.set('api_key', this.cfg.apiKey); // ★ 注入的凭据，⛔ 不落库/不进日志
    url.searchParams.set('query', q);
    url.searchParams.set('language', this.cfg.language);
    if (year != null && Number.isInteger(year)) url.searchParams.set(kind === 'movie' ? 'year' : 'first_air_date_year', String(year));

    const raw = await this.getJson(url);
    const results = (raw as { results?: unknown }).results;
    if (!Array.isArray(results)) throw new TmdbError('bad_response', 'TMDB 搜索响应结构无效');
    return results.map((r) => project(kind, r)).filter((c): c is TmdbCandidate => c !== null);
  }

  /** 电影详情（含 `runtime` / `imdb_id` / `genres`） */
  async movieDetails(tmdbId: number): Promise<TmdbCandidate | null> {
    return this.details('movie', tmdbId);
  }

  /** 剧集详情（含 `episode_run_time` / `genres`） */
  async tvDetails(tmdbId: number): Promise<TmdbCandidate | null> {
    return this.details('tv', tmdbId);
  }

  /** Catalog reads share authentication, timeout, transport and rate-limit handling. */
  async catalog(path: string, append?: string, language = this.cfg.language): Promise<any> {
    const url = new URL(`${this.cfg.baseUrl.replace(/\/+$/, '')}/${path}`);
    url.searchParams.set('api_key', this.cfg.apiKey);
    url.searchParams.set('language', language);
    if (append) { url.searchParams.set('append_to_response', append); url.searchParams.set('include_image_language', 'zh,en,null'); }
    return this.getJson(url);
  }

  async images(kind: 'movie' | 'tv', tmdbId: number): Promise<{ posters: string[]; backdrops: string[] }> {
    const url = new URL(`${this.cfg.baseUrl.replace(/\/+$/, '')}/${kind}/${tmdbId}/images`);
    url.searchParams.set('api_key', this.cfg.apiKey);
    url.searchParams.set('include_image_language', 'zh,en,null');
    const raw = await this.getJson(url) as Record<string, unknown>;
    if (!Array.isArray(raw.posters) || !Array.isArray(raw.backdrops)) throw new TmdbError('bad_response', 'TMDB 图片响应结构无效');
    const paths = (v: unknown): string[] => Array.isArray(v)
      ? v.map(x => asString(x?.file_path)).filter((x): x is string => x !== null) : [];
    return { posters: paths(raw.posters), backdrops: paths(raw.backdrops) };
  }

  /** Official title logos, portraits and images; local seasons bound request volume. */
  async presentation(kind: 'movie' | 'tv', tmdbId: number, seasons: number[] = [], supplied?: any): Promise<Presentation> {
    // Leave room for process startup and response delivery within the UI's 65s timeout.
    const deadline = Date.now() + 45_000;
    const read = async (path: string, append?: string): Promise<any> => {
      const url = new URL(`${this.cfg.baseUrl.replace(/\/+$/, '')}/${path}`);
      url.searchParams.set('api_key',this.cfg.apiKey);
      url.searchParams.set('language',this.cfg.language);
      if (append) { url.searchParams.set('append_to_response',append); url.searchParams.set('include_image_language','zh,en,null'); }
      return this.getJson(url, deadline);
    };
    const raw = supplied ?? await read(`${kind}/${tmdbId}`,'credits,images');
    if (raw.id !== tmdbId) throw new TmdbError('bad_response','TMDB 展示资料与作品不一致');
    const data = projectPresentation(raw, (path, size) => this.imageUrl(path, size));
    const list = (v: any): any[] => Array.isArray(v) ? v.filter(x=>x && typeof x==='object') : [];
    const image = (p: unknown, size: string) => this.imageUrl(asString(p),size);
    if (kind==='movie' && Number.isSafeInteger(raw.belongs_to_collection?.id)) {
      // Optional supplementary request: a missing collection must not discard actors/images.
      try {
        const collection=await read(`collection/${raw.belongs_to_collection.id}`);
        data.related=list(collection.parts).filter(p=>p.id!==tmdbId && Number.isSafeInteger(p.id)).sort((a,b)=>String(a.release_date||'').localeCompare(String(b.release_date||''))).map(p=>({
          tmdbId:p.id,title:asString(p.title)||asString(p.original_title)||'',year:String(p.release_date||'').slice(0,4),poster:image(p.poster_path,'w500')}));
      } catch { /* Retry through explicit refresh; core presentation remains usable. */ }
    }
    if (kind==='tv') {
      // Sequential requests prevent large libraries from flooding TMDB.
      for (const number of [...new Set(seasons)]) {
        if (Date.now() >= deadline) break;
        try {
          const season=await read(`tv/${tmdbId}/season/${number}`);
          for (const e of list(season.episodes)) if (Number.isInteger(e.episode_number)) data.episodes.push({
            seasonNumber:number,episodeNumber:e.episode_number,title:asString(e.name)||`第 ${e.episode_number} 集`,
            overview:asString(e.overview)||'',runtime:asNumber(e.runtime),still:image(e.still_path,'w780')});
        } catch { /* Local episode numbers and files remain available. */ }
      }
    }
    return data;
  }

  private async details(kind: 'movie' | 'tv', tmdbId: number): Promise<TmdbCandidate | null> {
    if (!this.hasApiKey()) throw new TmdbError('no_api_key', '未配置 TMDB API Key');
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) return null;
    const url = new URL(`${this.cfg.baseUrl.replace(/\/+$/, '')}/${kind}/${tmdbId}`);
    url.searchParams.set('api_key', this.cfg.apiKey);
    url.searchParams.set('language', this.cfg.language);
    const raw = await this.getJson(url);
    return project(kind, raw);
  }

  private async getJson(url: URL, deadline = Infinity): Promise<unknown> {
    if (!this.hasApiKey()) throw new TmdbError('no_api_key', '未配置 TMDB API Key');
    for (let attempt = 0; attempt < 2; attempt++) {
      const timeoutMs = Math.min(this.cfg.timeoutMs, deadline - Date.now());
      if (timeoutMs <= 0) throw new TmdbError('network_error', 'TMDB 请求超时，请检查网络');
      const ac = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const request = async () => {
          const res = await this.fetchImpl(url.toString(), { signal: ac.signal });
          if (res.status === 429 && attempt === 0) {
            const header = res.headers?.get('retry-after');
            const wait = header == null ? 1000 : (/^\d+(\.\d+)?$/.test(header)
              ? Number(header) * 1000 : Math.max(0, Date.parse(header) - Date.now()));
            // Never retry earlier than requested; long cooldowns are reported to the user.
            if (Number.isFinite(wait) && wait <= 2000) {
              await res.text();
              await new Promise(resolve => setTimeout(resolve, wait));
              return { retry: true };
            }
          }
          const retryHeader = res.headers?.get('retry-after');
          const retryAfter = retryHeader == null ? undefined : (/^\d+(\.\d+)?$/.test(retryHeader) ? Number(retryHeader) * 1000 : Math.max(0, Date.parse(retryHeader) - Date.now()));
          if (!res.ok) throw new TmdbError('http_error', res.status === 429
            ? 'TMDB 请求过于频繁，请稍后重试' : `TMDB 响应异常：HTTP ${res.status}`, res.status, Number.isFinite(retryAfter) ? retryAfter : undefined);
          let body;
          try { body = await res.json(); }
          catch { throw new TmdbError('bad_response', 'TMDB 返回了无效 JSON'); }
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new TmdbError('bad_response', 'TMDB 响应结构无效');
          }
          return { body };
        };
        const result = await Promise.race([request(), new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            ac.abort();
            reject(new TmdbError('network_error', 'TMDB 请求超时，请检查网络'));
          }, timeoutMs);
        })]);
        if ('retry' in result) continue;
        return result.body;
      } catch (e) {
        if (e instanceof TmdbError) throw e;
        // Neither fetch errors nor response messages may echo credential-bearing URLs.
        throw new TmdbError('network_error', 'TMDB 网络请求失败，请检查网络');
      } finally { clearTimeout(timer); }
    }
    throw new TmdbError('http_error', 'TMDB 请求过于频繁，请稍后重试', 429);
  }
}

/** TMDB 原始条目 → 归一化候选（★ 纯函数，便于单测） */
export function project(kind: 'movie' | 'tv', raw: unknown): TmdbCandidate | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = asNumber(o.id);
  if (id == null || !Number.isSafeInteger(id) || id <= 0) return null;

  const title = kind === 'movie'
    ? (asString(o.title) ?? asString(o.original_title) ?? '')
    : (asString(o.name) ?? asString(o.original_name) ?? '');
  if (!title) return null;

  const releaseDate = kind === 'movie'
    ? (asString(o.release_date) ?? null)
    : (asString(o.first_air_date) ?? null);

  let runtimeMin: number | null = null;
  if (kind === 'movie') runtimeMin = asNumber(o.runtime);
  else {
    const ert = o.episode_run_time;
    if (Array.isArray(ert) && ert.length > 0) runtimeMin = asNumber(ert[0]);
  }

  return {
    tmdbId: id,
    title,
    originalTitle: asString(o.original_title) ?? asString(o.original_name) ?? null,
    year: yearOf(releaseDate),
    releaseDate,
    overview: asString(o.overview),
    posterPath: asString(o.poster_path),
    backdropPath: asString(o.backdrop_path),
    voteAverage: asNumber(o.vote_average),
    voteCount: asNumber(o.vote_count),
    runtimeMin,
    genres: asStringArray(o.genres),
  };
}
