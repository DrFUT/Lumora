/** Desktop TMDB provider backed by the Lumora Cloud TMDB proxy. */
import {
  project,
  projectPresentation,
  TmdbError,
  type FetchLike,
  type TmdbCandidate,
  type TmdbKind,
  type TmdbProvider,
} from './tmdb_client.ts';
import type { Presentation } from '../repository/presentation.ts';

export interface CloudTmdbConfig {
  /** Cloud origin, for example `https://cloud.example.test`. */
  baseUrl: string;
  /** Optional Cloud user session. It is never a TMDB key. */
  accessToken?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

const DEFAULT_TIMEOUT_MS = 12_000;
const IMAGE_SIZES = new Set(['w185', 'w500', 'w780', 'h632', 'original']);
const RESOURCE_RE = /^(?:search\/(?:movie|tv)|trending\/movie\/week|(?:movie|tv)\/\d+(?:\/images|\/season\/\d+)?|collection\/\d+|person\/\d+)$/;

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined;
}

function errorCode(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const value = (body as { error?: unknown }).error;
  return typeof value === 'string' && /^[a-z0-9_]+$/.test(value) ? value : null;
}

function validLoopbackHttp(url: URL): boolean {
  return url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '::1');
}

export class CloudTmdbProvider implements TmdbProvider {
  readonly source = 'cloud' as const;
  private readonly baseUrl: string;
  private readonly accessToken: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;

  constructor(config: CloudTmdbConfig) {
    let parsed: URL;
    try { parsed = new URL(config.baseUrl); } catch { throw new Error('Cloud TMDB 地址无效'); }
    if (parsed.username || parsed.password || parsed.search || parsed.hash ||
        (parsed.protocol !== 'https:' && !validLoopbackHttp(parsed))) {
      throw new Error('Cloud TMDB 地址必须是 HTTPS 地址');
    }
    this.baseUrl = parsed.toString().replace(/\/+$/, '');
    this.accessToken = config.accessToken?.trim() ?? '';
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (!Number.isFinite(this.timeoutMs) || this.timeoutMs < 100 || this.timeoutMs > 60_000) {
      throw new Error('Cloud TMDB 超时时间无效');
    }
    const fetchImpl = config.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
    if (typeof fetchImpl !== 'function') throw new TmdbError('network_error', '缺少可用的 Cloud fetch 实现');
    this.fetchImpl = fetchImpl;
  }

  isConfigured(): boolean {
    return this.baseUrl.length > 0;
  }

  imageUrl(path: string | null, size = 'w500'): string | null {
    if (!path || !IMAGE_SIZES.has(size) || !/^\/[A-Za-z0-9_./-]{1,300}$/.test(path) || path.includes('..')) return null;
    return `${this.baseUrl}/v1/tmdb/images/${size}${path}`;
  }

  async searchMovie(title: string, year?: number | null): Promise<TmdbCandidate[]> {
    return this.search('movie', title, year);
  }

  async searchTv(title: string, year?: number | null): Promise<TmdbCandidate[]> {
    return this.search('tv', title, year);
  }

  async movieDetails(tmdbId: number): Promise<TmdbCandidate | null> {
    return this.details('movie', tmdbId);
  }

  async tvDetails(tmdbId: number): Promise<TmdbCandidate | null> {
    return this.details('tv', tmdbId);
  }

  async catalog(path: string, append?: string, language = 'zh-CN'): Promise<any> {
    const resource = path.replace(/^\/+/, '');
    if (!RESOURCE_RE.test(resource)) throw new TmdbError('http_error', 'Cloud TMDB 目录请求不受支持', 400);
    const query: Record<string, string> = { language };
    if (append) {
      query.append_to_response = append;
      query.include_image_language = 'zh,en,null';
    }
    return this.requestJson(resource, query);
  }

  async images(kind: TmdbKind, tmdbId: number): Promise<{ posters: string[]; backdrops: string[] }> {
    this.assertId(tmdbId);
    const raw = await this.requestJson(`${kind}/${tmdbId}/images`, { language: 'zh-CN', include_image_language: 'zh,en,null' });
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.posters) || !Array.isArray(raw.backdrops)) {
      throw new TmdbError('bad_response', 'Cloud TMDB 图片响应结构无效');
    }
    const paths = (value: unknown): string[] => Array.isArray(value)
      ? value.map(item => stringValue(item && typeof item === 'object' ? (item as { file_path?: unknown }).file_path : null))
        .filter((item): item is string => item !== null)
      : [];
    return { posters: paths(raw.posters), backdrops: paths(raw.backdrops) };
  }

  async presentation(kind: TmdbKind, tmdbId: number, seasons: number[] = [], supplied?: any): Promise<Presentation> {
    this.assertId(tmdbId);
    const deadline = Date.now() + 45_000;
    const read = (path: string, append?: string) => {
      const query: Record<string, string> = { language: 'zh-CN' };
      if (append) { query.append_to_response = append; query.include_image_language = 'zh,en,null'; }
      return this.requestJson(path, query, deadline);
    };
    const raw = supplied ?? await read(`${kind}/${tmdbId}`, 'credits,images');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.id !== tmdbId) {
      throw new TmdbError('bad_response', 'Cloud TMDB 展示资料与作品不一致');
    }
    const data = projectPresentation(raw, (path, size) => this.imageUrl(path, size));
    if (kind === 'movie' && Number.isSafeInteger(raw.belongs_to_collection?.id)) {
      try {
        const collection = await read(`collection/${raw.belongs_to_collection.id}`);
        data.related = (Array.isArray(collection.parts) ? collection.parts : [])
          .filter((item: any) => item && item.id !== tmdbId && Number.isSafeInteger(item.id))
          .sort((a: any, b: any) => String(a.release_date || '').localeCompare(String(b.release_date || '')))
          .map((item: any) => ({
            tmdbId: item.id,
            title: stringValue(item.title) || stringValue(item.original_title) || '',
            year: String(item.release_date || '').slice(0, 4),
            poster: this.imageUrl(stringValue(item.poster_path), 'w500'),
          }));
      } catch { /* Collection data is supplementary to the core presentation. */ }
    }
    if (kind === 'tv') {
      for (const number of [...new Set(seasons)]) {
        if (Date.now() >= deadline) break;
        try {
          const season = await read(`tv/${tmdbId}/season/${number}`);
          for (const episode of Array.isArray(season.episodes) ? season.episodes : []) {
            if (!episode || !Number.isInteger(episode.episode_number)) continue;
            data.episodes.push({
              seasonNumber: number,
              episodeNumber: episode.episode_number,
              title: stringValue(episode.name) || `第 ${episode.episode_number} 集`,
              overview: stringValue(episode.overview) || '',
              runtime: typeof episode.runtime === 'number' && Number.isFinite(episode.runtime) ? episode.runtime : null,
              still: this.imageUrl(stringValue(episode.still_path), 'w780'),
            });
          }
        } catch { /* Local episode records remain available when a supplement fails. */ }
      }
    }
    return data;
  }

  private async search(kind: TmdbKind, title: string, year?: number | null): Promise<TmdbCandidate[]> {
    const query: Record<string, string> = { query: String(title || '').trim(), language: 'zh-CN' };
    if (year != null && Number.isInteger(year)) query[kind === 'movie' ? 'year' : 'first_air_date_year'] = String(year);
    if (!query.query) return [];
    const raw = await this.requestJson(`search/${kind}`, query);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.results)) {
      throw new TmdbError('bad_response', 'Cloud TMDB 搜索响应结构无效');
    }
    return raw.results.map((item: unknown) => project(kind, item)).filter((item: TmdbCandidate | null): item is TmdbCandidate => item !== null);
  }

  private async details(kind: TmdbKind, tmdbId: number): Promise<TmdbCandidate | null> {
    this.assertId(tmdbId);
    return project(kind, await this.requestJson(`${kind}/${tmdbId}`, { language: 'zh-CN' }));
  }

  private assertId(tmdbId: number): void {
    if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) throw new TmdbError('bad_response', 'TMDB ID 不合法');
  }

  private async requestJson(resource: string, query: Record<string, string> = {}, deadline = Infinity): Promise<any> {
    if (!RESOURCE_RE.test(resource)) throw new TmdbError('http_error', 'Cloud TMDB 资源不受支持', 400);
    const timeoutMs = Math.min(this.timeoutMs, deadline - Date.now());
    if (timeoutMs <= 0) throw new TmdbError('network_error', 'Cloud TMDB 请求超时，请检查网络', 504);
    const url = new URL(`${this.baseUrl}/v1/tmdb/${resource}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const headers: Record<string, string> = { accept: 'application/json' };
    if (this.accessToken) headers.authorization = `Bearer ${this.accessToken}`;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = await Promise.race([
        this.fetchImpl(url.toString(), { method: 'GET', headers, signal: controller.signal }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new TmdbError('network_error', 'Cloud TMDB 请求超时，请检查网络', 504)); }, timeoutMs); }),
      ]);
      let body: unknown = null;
      try { body = await response.json(); } catch { body = null; }
      if (!response.ok) throw this.errorForResponse(response.status, response.headers?.get('retry-after'), body);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TmdbError('bad_response', 'Cloud TMDB 响应结构无效');
      return body;
    } catch (error) {
      if (error instanceof TmdbError) throw error;
      throw new TmdbError('network_error', 'Cloud TMDB 网络请求失败，请检查网络');
    } finally {
      clearTimeout(timer);
    }
  }

  private errorForResponse(status: number, retryAfter: string | null, body: unknown): TmdbError {
    const code = errorCode(body);
    if (status === 401 || status === 403) return new TmdbError('http_error', 'Cloud TMDB 未授权，请先登录 Cloud', status);
    if (status === 429) return new TmdbError('http_error', 'Cloud TMDB 请求过于频繁，请稍后重试', status, retryAfterMs(retryAfter));
    if (status === 504 || code === 'tmdb_timeout') return new TmdbError('network_error', 'Cloud TMDB 请求超时，请稍后重试', status);
    if (status === 502 || code === 'tmdb_unavailable' || code === 'image_unavailable') return new TmdbError('network_error', 'Cloud TMDB 上游不可用，请稍后重试', status);
    if (status === 503 && code === 'tmdb_not_configured') return new TmdbError('http_error', 'Cloud 尚未配置 TMDB 服务', status);
    return new TmdbError('http_error', `Cloud TMDB 响应异常：HTTP ${status}`, status);
  }
}
