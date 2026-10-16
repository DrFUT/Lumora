/**
 * WebDAV 协议层（S6-3）—— 零依赖的最小 PROPFIND 客户端
 *
 * ★ 本文件**只懂 WebDAV 协议**，不懂业务：
 *   它不认识 Work / media_file / 任何缓存表，也不认识 115。
 *   业务语义在 `provider.ts` 的 `WebDavProvider` 里组装。
 *
 * ★★ 边界（ADR-0006）：
 *   - 只消费**标准 WebDAV 语义**（PROPFIND / GET / Basic 认证）
 *   - ❌ 没有 115 私有 API、❌ 没有登录模拟、❌ 没有自动转存
 *   - `driver` 只用于日志与默认档位，不改变任何请求逻辑
 *
 * 为什么自己解析 XML 而不引依赖：项目保持**零运行时依赖**，
 * 且我们只需要 multistatus 里的 5 个字段（正则足够且可控）。
 */

import type { RangeCapability } from '../repository/types.ts';

export interface DavConfig {
  /** 形如 `http://host:port/dav` 或 `https://host/dav`，末尾不带 `/` */
  baseUrl: string;
  /** Basic 认证。★ 密码由 Service 从凭据管理器取，不落库 */
  auth?: { username: string; password: string } | null;
  /** 单请求超时（毫秒） */
  timeoutMs?: number;
  /** 附加请求头（网关可能需要） */
  headers?: Record<string, string>;
}

/** PROPFIND 返回的一条资源 */
export interface DavResource {
  /** 资源的完整 URL */
  href: string;
  /** 经解码的显示名（可能带原始字符） */
  displayName: string;
  isDirectory: boolean;
  /** 目录通常没有 */
  sizeBytes: number | null;
  mtimeSec: number | null;
  etag: string | null;
}

/** ★ 错误分类（设计 §3.6 的 8 类，这里收敛为 5 个判定结果） */
export type DavErrorKind =
  | 'auth'        // 401 / 403 —— 凭据错或没权限
  | 'notfound'    // 404 —— 路径不存在
  | 'ratelimited' // 429 —— 被限流（115 网关常见）
  | 'server'      // 5xx —— 服务端故障
  | 'network';    // 超时 / DNS / 连接重置 / 解析失败

export class DavError extends Error {
  readonly kind: DavErrorKind;
  readonly status: number | null;
  readonly retryAfterMs?: number;

  constructor(kind: DavErrorKind, message: string, status: number | null = null, retryAfterMs?: number) {
    super(message);
    this.name = 'DavError';
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/** HTTP 状态码 → 错误分类 */
export function classifyStatus(status: number): DavErrorKind {
  if (status === 401 || status === 403) return 'auth';
  if (status === 404 || status === 410) return 'notfound';
  if (status === 429) return 'ratelimited';
  if (status >= 500) return 'server';
  return 'network';
}

/**
 * 把"错误分类"翻译成人话（写进 `source.last_error` 的那一句）。
 * ★ 让用户在设置页看到"115 源认证失败"，而不是泛泛的"WebDAV 失败"。
 */
export function describeDavError(err: DavError, driver?: string): string {
  const who = driver ? `${driver} 源` : 'WebDAV 源';
  switch (err.kind) {
    case 'auth':        return `${who}认证失败（${err.status}）—— 检查用户名 / 密码 / 网关权限`;
    case 'notfound':    return `${who}路径不存在（${err.status}）—— 库根路径可能已变更`;
    case 'ratelimited': return `${who}被限流（429）—— 降低并发后重试`;
    case 'server':      return `${who}服务端故障（${err.status}）`;
    case 'network':     return `${who}网络不可达 —— ${err.message}`;
  }
}

// ------------------------------------------------------------------ URL

/**
 * 拼 URL。**每一段单独编码** —— 115 / OpenList 场景里中文与特殊字符是常态，
 * 整串编码会把 `/` 也吃掉，整串不编码会 400。
 */
export function davUrl(baseUrl: string, ...pathSegments: string[]): string {
  const base = baseUrl.replace(/\/+$/, '');
  const seg = pathSegments
    .filter((s) => s !== '')
    .map((s) => s.split('/').filter((p) => p !== '').map(encodeURIComponent).join('/'))
    .filter((s) => s !== '')
    .join('/');
  return seg ? `${base}/${seg}` : base;
}

// ------------------------------------------------------------- 请求

export interface DavRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  /** 覆盖 config.timeoutMs */
  timeoutMs?: number;
  signal?: AbortSignal;
  /**
   * ★ **不读**响应体（拿到 status / headers 后立刻 cancel 流）。
   *
   * 必须存在的场景 —— Range 探测：
   *   服务端若**忽略** `Range`，会返回 `200` + **整个文件**。
   *   而 `davRequest` 默认 `await res.text()` —— 那等于把 60GB 下载进内存，
   *   **正是设计 §4.1 要防的事**。探测能力本身绝不允许产生实际下载。
   */
  discardBody?: boolean;
  /**
   * ★ S6-5：按**二进制**读响应体（`Uint8Array`）。
   *
   * 默认按 UTF-8 文本读 —— 那会把 Range 读回来的**媒体字节**解码损坏，
   * 所以远程探测必须显式要求二进制。
   */
  responseType?: 'text' | 'bytes';
  /**
   * ★★ S6-5：**只有** status 命中时才读响应体，否则立刻 `cancel` 并抛错。
   *
   * Range 读取专用闸门：服务端忽略 `Range` 时回 `200` + **全量文件**，
   * 此时"先读 body 再判 status"已经晚了 —— 字节早就进内存了。
   */
  expectStatus?: number;
}

/** 请求结果。`bytes` 仅在 `responseType: 'bytes'` 时有值 */
export interface DavResponse {
  status: number;
  /** 文本响应体（二进制模式下为空串） */
  body: string;
  headers: Headers;
  /** ★ 二进制响应体（`responseType: 'bytes'`） */
  bytes: Uint8Array | null;
}

/** 发一个请求。失败抛 `DavError`（已分类） */
export async function davRequest(
  cfg: DavConfig,
  url: string,
  opts: DavRequestOptions = {},
): Promise<DavResponse> {
  const headers: Record<string, string> = { ...(cfg.headers ?? {}), ...(opts.headers ?? {}) };
  if (cfg.auth) {
    const raw = `${cfg.auth.username}:${cfg.auth.password}`;
    headers.Authorization = `Basic ${Buffer.from(raw, 'utf8').toString('base64')}`;
  }

  const signals: AbortSignal[] = [];
  if (opts.signal) signals.push(opts.signal);
  const timeoutMs = opts.timeoutMs ?? cfg.timeoutMs ?? 30_000;
  signals.push(AbortSignal.timeout(timeoutMs));

  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body,
      signal: AbortSignal.any(signals),
    });
  } catch (err) {
    const e = err as Error;
    const kind: DavErrorKind = e.name === 'TimeoutError' ? 'network' : 'network';
    throw new DavError(kind, e.name === 'TimeoutError' ? `请求超时（${timeoutMs}ms）` : e.message);
  }

  // ★★ expectStatus 闸门：**在读任何字节之前**先判 status。
  if (!res.ok && res.status !== 207 && opts.expectStatus === undefined) {
    const retry = res.headers.get('retry-after');
    const retryAfterMs = retry == null ? undefined : /^\d+$/.test(retry)
      ? Number(retry) * 1000 : Math.max(0, Date.parse(retry) - Date.now());
    await cancelBody(res);
    throw new DavError(classifyStatus(res.status), `HTTP ${res.status}`, res.status,
      Number.isFinite(retryAfterMs) ? retryAfterMs : undefined);
  }
  //    Range 请求被忽略时服务端回 200 + 全量 —— 读了就是下载整个文件。
  if (opts.expectStatus !== undefined && res.status !== opts.expectStatus) {
    await cancelBody(res);
    throw new DavError(
      classifyStatus(res.status),
      `期望 HTTP ${opts.expectStatus}，实际 ${res.status}`,
      res.status,
    );
  }

  // ★ discardBody：只关心 status / headers，绝不把 body 读进内存
  //   （调用方 = Range 探测，服务端可能塞回整个文件）
  if (opts.discardBody) {
    await cancelBody(res);
    if (!res.ok && res.status !== 207) {
      throw new DavError(classifyStatus(res.status), `HTTP ${res.status}`, res.status);
    }
    return { status: res.status, body: '', headers: res.headers, bytes: null };
  }

  if (opts.responseType === 'bytes') {
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!res.ok && res.status !== 207) {
      throw new DavError(classifyStatus(res.status), `HTTP ${res.status}`, res.status);
    }
    return { status: res.status, body: '', headers: res.headers, bytes };
  }

  const body = await res.text();
  if (!res.ok && res.status !== 207) {
    throw new DavError(classifyStatus(res.status), `HTTP ${res.status}`, res.status);
  }
  return { status: res.status, body, headers: res.headers, bytes: null };
}

/** 丢弃响应体（cancel 流 + 兜底）。永不抛错 */
async function cancelBody(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    /* 流已关闭 / 不支持 cancel —— 都不影响判定 */
  }
}

/**
 * ★ S6-5：区间读取（`GET` + `Range: bytes=from-to`，**闭区间**）。
 *
 * ★★ 三条硬保护（缺一条就可能把整个文件下载下来）：
 *   1. `expectStatus: 206` —— 服务端忽略 Range 回 200 时**不读 body**
 *   2. 二进制读取（`responseType: 'bytes'`）—— 不能被 UTF-8 解码损坏
 *   3. 长度超限在**调用方**（`WebDavProvider.readRange`）拦截，本层只如实返回
 *
 * @returns 实际读到的字节。`416`（越界）→ 返回**空数组**（不是错误，见 Provider 契约）
 */
export async function davGetRange(
  cfg: DavConfig,
  url: string,
  from: number,
  to: number,
  opts: DavRequestOptions = {},
): Promise<Uint8Array> {
  try {
    const res = await davRequest(cfg, url, {
      ...opts,
      method: 'GET',
      headers: { ...(opts.headers ?? {}), Range: `bytes=${from}-${to}` },
      expectStatus: 206,
      responseType: 'bytes',
    });
    return res.bytes ?? new Uint8Array(0);
  } catch (err) {
    // ★ from 超出文件大小 → 416。契约要求"返回 0 字节，不是错误"
    if (err instanceof DavError && err.status === 416) return new Uint8Array(0);
    throw err;
  }
}

// ------------------------------------------------------------- PROPFIND

const PROPFIND_BODY =
  '<?xml version="1.0"?>' +
  '<d:propfind xmlns:d="DAV:"><d:prop>' +
  '<d:displayname/><d:getcontentlength/><d:getlastmodified/><d:getetag/><d:resourcetype/>' +
  '</d:prop></d:propfind>';

/**
 * PROPFIND。
 *
 * - `Depth: 1` → 直接子项（**不含自身**，由调用方处理）
 * - `Depth: 0` → 只有自身
 *
 * ★ 不用 `Depth: infinity` —— 多数网盘网关直接 403（设计 §4.4）。
 */
export async function propfind(
  cfg: DavConfig,
  url: string,
  depth: 0 | 1,
  opts: DavRequestOptions = {},
): Promise<DavResource[]> {
  // ★ 运行时守卫：类型层挡不住 `any` / 动态调用（比如从配置 JSON 里读到的 depth）。
  //   infinity 会被绝大多数网盘网关直接 403，等于把整轮枚举干掉。
  if (depth !== 0 && depth !== 1) {
    throw new Error(
      `PROPFIND Depth 只允许 0 或 1，收到 ${String(depth)}（infinity 被网关普遍 403）`,
    );
  }

  const res = await davRequest(cfg, url, {
    ...opts,
    method: 'PROPFIND',
    // ★★ `opts.headers` 必须在 Depth **之前**展开。
    //    反过来的话，调用方传 `headers: { Depth: 'infinity' }` 就能**覆盖**掉这里的 Depth，
    //    让上面的类型守卫形同虚设（历史 bug：展开顺序写反了）。
    headers: { ...(opts.headers ?? {}), Depth: String(depth), 'Content-Type': 'application/xml' },
    body: PROPFIND_BODY,
  });

  if (res.status !== 207) {
    throw new DavError(classifyStatus(res.status), `PROPFIND 返回 ${res.status}`, res.status);
  }
  const all = parseMultistatus(res.body, url);

  // ★ Depth:1 的响应**包含资源自身**（RFC 4918）。不剔掉它，递归会走进 "电影/电影/电影…"
  if (depth === 1) return splitSelf(all, url).children;
  return all;
}

/**
 * 分离**自身**与**子项**（RFC 4918：Depth:1 的响应包含资源自身）。
 *
 * ★★ 为什么单独导出：调用方常常需要**资源自身**的属性（尤其是目录的 `etag`），
 *   而 `propfind(depth=1)` 会把自身过滤掉（防无限递归）。
 *   有了本函数，拿 `self.etag` 与拿子项是**同一次请求**，不产生额外开销。
 *
 * @returns `self` 为 null 表示响应里没找到自身（异常服务端）
 */
export function splitSelf(
  all: DavResource[],
  url: string,
): { self: DavResource | null; children: DavResource[] } {
  const key = pathOf(url);
  let self: DavResource | null = null;
  const children: DavResource[] = [];
  for (const r of all) {
    // ★ 只认第一个自身项（理论上只有一个）
    if (self === null && pathOf(r.href) === key) self = r;
    else children.push(r);
  }
  return { self, children };
}

/**
 * 一次 PROPFIND Depth:1，同时拿到**自身**与**子项**。
 *
 * ★ 与 `propfind(depth=1)` 的差别：本函数**保留**自身资源。
 *   用于"既要下钻、又想记下目录自身 etag"的场景（S6-4：供编排层记录目录状态）。
 *   ⚠️ 调用方必须自己保证不会把 `self` 当成子目录递归进去。
 */
export async function propfindTree(
  cfg: DavConfig,
  url: string,
  opts: DavRequestOptions = {},
): Promise<{ self: DavResource | null; children: DavResource[] }> {
  const res = await davRequest(cfg, url, {
    ...opts,
    method: 'PROPFIND',
    headers: { ...(opts.headers ?? {}), Depth: '1', 'Content-Type': 'application/xml' },
    body: PROPFIND_BODY,
  });
  if (res.status !== 207) {
    throw new DavError(classifyStatus(res.status), `PROPFIND 返回 ${res.status}`, res.status);
  }
  return splitSelf(parseMultistatus(res.body, url), url);
}

/** 用于"是不是同一个资源"的比较：解码后的路径、去掉结尾斜杠 */
function pathOf(u: string): string {
  try {
    return decodeURIComponent(new URL(u).pathname).replace(/\/+$/, '');
  } catch {
    return u;
  }
}

/**
 * 解析 `207 Multi-Status`。
 *
 * ★ 只取 5 个字段；命名空间前缀可能是任意的（`d:` / `D:` / 无前缀），
 *   所以正则里的前缀一律做成可选。
 */
export function parseMultistatus(xml: string, baseUrl: string): DavResource[] {
  const out: DavResource[] = [];
  const blocks = xml.match(/<(?:[\w.-]+:)?response\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?response>/gi) ?? [];

  for (const block of blocks) {
    // ★ 207 Multi-Status 允许**每个 response 自带 status**（RFC 4918）。
    //   服务端可以对"读不到的子项"返回 404 却仍把它列在响应里 ——
    //   不过滤的话，这些**根本不存在的资源会被当成正常文件入库**（静默产生错误数据）。
    //   ★ status 缺失 = 成功（老服务端常省略）。
    const codes = statusCodesOf(block);
    // 没有 status = 成功（老服务端常省略）；
    // 有 status 则**只要有一个 2xx** 就算成功 —— 一个 response 可能有多个 propstat
    // （"部分属性拿不到"会给出 404 的 propstat，但资源本身是存在的）。
    if (codes.length > 0 && !codes.some((c) => c >= 200 && c < 300)) continue;

    const href = textOf(block, 'href');
    if (!href) continue;

    const displayName = textOf(block, 'displayname') ?? decodeHref(href);
    const isDir = isDirectory(block);
    const sizeRaw = textOf(block, 'getcontentlength');
    const mtimeRaw = textOf(block, 'getlastmodified');
    const etag = textOf(block, 'getetag');

    const sizeBytes = sizeRaw !== null && sizeRaw !== '' && Number.isFinite(Number(sizeRaw))
      ? Number(sizeRaw)
      : null;

    let mtimeSec: number | null = null;
    if (mtimeRaw) {
      const t = Date.parse(mtimeRaw);
      mtimeSec = Number.isFinite(t) ? Math.floor(t / 1000) : null;
    }

    out.push({
      href: new URL(href, baseUrl).href,
      displayName,
      isDirectory: isDir,
      sizeBytes,
      mtimeSec,
      etag: etag ? etag.replace(/^W\//, '').replace(/^"|"$/g, '') : null,
    });
  }
  return out;
}

/**
 * 目录判定：`<resourcetype>` 里有没有 `<collection/>`。
 *
 * ★ 必须**限定在 resourcetype 元素内**，而不是"块内任意位置出现 collection 就当目录"
 *   —— 后者虽然实际中极少误判，但严格性不足（比如某个 displayname 里含该词）。
 *
 * ★ `resourcetype` **缺失**时回退到宽松判定。方向是**宁可把文件误判成目录**：
 *   · 误判成目录 → 多发一次 PROPFIND 并失败 → 记 partial（**只是慢，且安全**）
 *   · 误判成文件 → 整棵子树被漏掉（**静默漏数据**，与 Q-aa 担心的同类）
 */
function isDirectory(block: string): boolean {
  const rt = elementOf(block, 'resourcetype');
  const scope = rt ?? block; // rt === null → 元素缺失（自闭合或根本没给）
  return /<(?:[\w.-]+:)?collection\b/i.test(scope);
}

/** 取块内**全部** `<d:status>` 的三位状态码（可能有多个 propstat，各带自己的 status） */
function statusCodesOf(block: string): number[] {
  const out: number[] = [];
  const re = /<(?:[\w.-]+:)?status\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?status>/gi;
  for (const m of block.matchAll(re)) {
    const n = (m[1] ?? '').match(/\b(\d{3})\b/);
    if (n) out.push(Number(n[1]));
  }
  return out;
}

/** 取整个元素（含内容）。自闭合（`<x/>`）匹配不到 → null */
function elementOf(block: string, tag: string): string | null {
  const m = block.match(
    new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`, 'i'),
  );
  return m ? (m[0] ?? null) : null;
}

function textOf(block: string, tag: string): string | null {
  const m = block.match(
    new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`, 'i'),
  );
  return m ? decodeXmlText((m[1] ?? '').trim()) : null;
}

function decodeXmlText(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, entity: string) => {
    const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    if (entity[0] !== '#') return named[entity.toLowerCase()] ?? match;
    const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code) : match;
  });
}

/** Resource identity comes from href; displayname can be an arbitrary alias. */
export function davChildName(href: string, directoryUrl: string): string {
  const child = new URL(href);
  const parent = new URL(directoryUrl);
  if (child.origin !== parent.origin || child.username || child.password || child.search || child.hash) {
    throw new Error('WebDAV returned an invalid child resource');
  }
  const segments = (url: URL) => url.pathname.replace(/\/+$/, '').split('/').map(s => decodeURIComponent(s));
  const a = segments(parent), b = segments(child);
  if (b.length !== a.length + 1 || a.some((s, i) => s !== b[i])) throw new Error('WebDAV child is outside the requested directory');
  const name = b[b.length - 1];
  if (!name || name === '.' || name === '..' || /[\\/\u0000-\u001f]/.test(name)) throw new Error('WebDAV returned an invalid child name');
  return name;
}

/** href 的最后一段，且解码（`%E7%94%B5%E5%BD%B1` → `电影`） */
function decodeHref(href: string): string {
  let s = href.replace(/\/+$/, '');
  const i = s.lastIndexOf('/');
  if (i >= 0) s = s.slice(i + 1);
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

// ------------------------------------------------------- Range 能力探测

/**
 * 探测服务端是否支持 Range（★ 这是 `rangeCapability()` 的答案来源）。
 *
 * 做法：对目标文件发 `Range: bytes=0-0`（1 字节），**且不读响应体**：
 * - `206` + `Content-Range` → **`supported`**
 * - `200`（忽略 Range，把整个文件塞回来了）→ **`unsupported`**
 * - 网络错误 / 超时 / 4xx / 5xx → **`unknown`**
 *
 * ★★ 三态，不是二态（Q-al）：
 *   探测**本身**失败 ≠ 服务端不支持。把二者混成 false，
 *   等于"一次网络抖动就永久按不支持处理"，把"我其实还不知道"这个信息丢掉。
 *   `unknown` 下一轮可以再测；`unsupported` 才是"别再浪费请求"。
 *
 * ★ `discardBody: true` —— 服务端忽略 Range 时会回 200 + 全量，
 *   读了就是下载整个文件（设计 §4.1 明令禁止）。
 */
export async function detectRangeSupport(
  cfg: DavConfig,
  url: string,
  opts: DavRequestOptions = {},
): Promise<RangeCapability> {
  let res: { status: number; headers: Headers };
  try {
    res = await davRequest(cfg, url, {
      ...opts,
      method: 'GET',
      headers: { ...(opts.headers ?? {}), Range: 'bytes=0-0' },
      discardBody: true,
    });
  } catch {
    // ★ 探测失败 ≠ 不支持：保持 unknown，下一轮可重试
    return 'unknown';
  }

  if (res.status === 206 && (res.headers.get('content-range') ?? '') !== '') return 'supported';
  if (res.status === 200) return 'unsupported'; // 明确忽略 Range
  return 'unknown';
}
