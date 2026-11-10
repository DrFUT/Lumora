/**
 * StorageProvider —— 数据源抽象（用户口径命名，**不是** MediaSource）
 *
 * 等价物：docs/SCAN_SYSTEM_DESIGN.md §2.2、`docs/architecture.md` §4.3 的 `MediaSource`。
 * 用户 2026-09-26 确认抽象名为 **`StorageProvider`**。
 *
 * ★★ 每个 Provider 必须自报 `probeMode()`。
 *    调用方**不得**因为本地 ffprobe 成功就给远程源升级到 `full` ——
 *    "115 挂载盘跑完整 ffprobe" 等于把 60GB 下载一遍（设计 §4.1）。
 *
 * S4 只实现 `LocalProvider`。`WebDavProvider` 保持**接口兼容**（能 new、能问能力），
 * 但 `list` / `stat` 抛 `NotImplementedError` —— 它在 S6 实现。
 */

import { open, readdir, stat } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { FileStat, ProbeMode, RawEntry, SourceKind } from './types.ts';
import type { DirReplayEntry, RangeCapability } from '../repository/types.ts';
import { NotImplementedError, SourceUnreachableError } from './types.ts';
import {
  davUrl, davChildName, propfind, propfindTree, detectRangeSupport, davGetRange, describeDavError, DavError,
} from './webdav.ts';
import type { DavConfig, DavResource } from './webdav.ts';

/**
 * ★ 远程探测单次读取上限（设计 §5.1 / §5.2）
 *
 * 8MB 足够拿到容器 / 视频轨 / 音轨 / 字幕轨 / HDR 元数据。
 * ★ 这是一条**硬上限**：任何"为了拿更准的数据多读一点"的想法都要先改 ADR-0006。
 */
export const REMOTE_PROBE_BYTES = 8 * 1024 * 1024;

/**
 * ★ 目录枚举结果（S6-4，`onDir` 回调的参数）。
 *
 * ★ Provider **不知道**这些数字会被存到哪里 —— 它只是如实汇报自己看到了什么。
 */
export interface DirStat {
  /** 目录自身的 etag（很多网关不返回 → null） */
  etag: string | null;
  mtimeSec: number | null;
  /** 直接子项数（含子目录） */
  childCount: number;
  /** ★ 子树内**全部**视频文件数（含后代目录） */
  videoCount: number;
  sizeSum: number;
  /** ★ 子树内全部视频文件（短路回放用） */
  entries: DirReplayEntry[];
}

export interface ListOptions {
  /** Bounded remote enumeration; checkpoint is committed by the service after import. */
  batch?: {
    maxFiles: number;
    maxDirectories: number;
    requestDelayMs: number;
    cursor: DavScanCursor;
  };
  /** 相对库根的路径，'' 表示根 */
  subPath?: string;
  maxDepth?: number;
  signal?: AbortSignal;

  /**
   * ★ S6-4：是否**为短路采集目录自身 etag**（需先发一次 `Depth: 0`）。
   *
   * **默认 false** —— 短路判定需要目录 etag，而拿到它必须先发请求；
   * 在"不短路"的默认配置下（`trustDirEtag=0`）那次请求是**纯浪费**。
   * ★ 关闭时行为与 S6-3 **完全一致**（PROPFIND 次数不增加）。
   */
  dirEtagProbe?: boolean;

  /**
   * ★ S6-4：目录短路查询 —— **依赖注入**（这是"Scanner 不感知缓存"的兑现方式）。
   *
   * Provider 只是**调用这个函数**，不知道它背后是数据库、是内存还是别的什么；
   * `scanner/**` 里也**不出现**任何缓存模块的名字。
   *
   * @param relDir 相对库根的目录路径（**库根为 `''`**）
   * @returns 命中短路 → 返回回放条目（**可以是空数组**：空目录就该短路）；
   *          `undefined` → 不短路，正常下钻
   */
  dirSnapshot?: (
    relDir: string,
    etag: string | null,
    mtimeSec: number | null,
  ) => readonly DirReplayEntry[] | undefined;

  /**
   * ★ S6-4：每**真正下钻**完一个目录回调一次（编排层据此写缓存）。
   *
   * ★★ **短路命中的目录不会触发本回调** —— 没下钻就不该更新缓存，
   *     更不该刷新 `scanned_at`（Q-ao：缓存命中 ≠ 实际扫描）。
   * ★ 枚举失败的目录同样不会触发（失败已记进 `failedPaths()`）。
   */
  onDir?: (relDir: string, stat: DirStat) => void;
}

export interface DavScanCursor {
  directories: { path: string; depth: number }[];
  pending: DirReplayEntry[];
  visited: string[];
  totalFiles: number;
  totalDirectories: number;
  complete: boolean;
  errorStatus?: number | null;
  retryAfterMs?: number;
}

export interface StorageProvider {
  readonly kind: SourceKind;
  /** ★ 探测能力自报：这是降级策略的唯一来源 */
  probeMode(): ProbeMode;
  /** 是否支持可靠 mtime（部分网盘只给 size） */
  hasReliableMtime(): boolean;
  /** 建议并发度（挂载盘要压到 1–2） */
  maxConcurrency(): number;
  /** ★ S6-1 新增：是否支持**区间读取**（Range）。= `rangeCapability() === 'supported'` */
  supportsRange(): boolean;
  /**
   * ★ S6-3 新增：Range 能力**三态**（Q-aj / Q-al，ADR-0021）。
   *
   * - `unknown`     —— 没测过，或**探测本身失败**（网络 / 超时）→ 下一轮**可再测**
   * - `supported`   —— 实测 `206` + `Content-Range`
   * - `unsupported` —— 实测服务端忽略 Range（返回 `200` 全量）→ 别再浪费请求
   *
   * ★★ 为什么不能只有 `supportsRange()` 布尔：二态会把 `unknown` 与 `unsupported`
   *     压成同一个 `false` —— 一次网络抖动就永久按"不支持"处理，
   *     把"我其实还不知道"这个信息丢掉。
   *
   * ★ 缓存位置（Q-aj = C）：**判定用内存**（每轮首测，成本 1 字节），
   *   数据库那一列**只用于展示**，绝不参与判定（服务端能力会变，陈旧值 = 静默错误）。
   *
   * 可选实现 —— 缺省视为 `'unknown'`。
   */
  rangeCapability?(): RangeCapability;
  /**
   * ★ S6-1 新增：单次探测允许读取的**最大字节数**。`null` = 不限（本地盘）。
   *
   * 调用方（探测层）必须遵守；这是"远程源不得下载整个文件"在接口层的第二道闸。
   */
  probeMaxBytes(): number | null;
  /** 递归枚举。失败抛 SourceUnreachableError（调用方据此**中止且不标 missing**） */
  list(rootPath: string, opts?: ListOptions): Promise<RawEntry[]>;
  stat(rootPath: string, relPath: string): Promise<FileStat | null>;
  /**
   * ★ S6-1 新增：读 `[from, to]` **闭区间**字节（长度 = to - from + 1）。
   *
   * - 只允许**探测层**调用，且不得超过 `probeMaxBytes()`
   * - 读不到文件 → **抛错**（不静默返回空数组，空数组会被误认为"文件是空的"）
   * - `from` 超出文件大小 → 返回 0 字节（不是错误）
   */
  readRange(rootPath: string, relPath: string, from: number, to: number): Promise<Uint8Array>;
  /**
   * ★ S6-1 新增：播放/外部处理用的**可访问定位串**。
   *
   * - 本地盘 → `file:///...`；WebDAV → 绝对 URL
   * - ★ Scanner 与 Probe **都不关心**它的内容，播放层才是它的消费者
   * - ★ 契约 `PlayableLocation.uri` 的**唯一来源**就是本方法（T3.3 · IPC-1）
   */
  resolveUrl(rootPath: string, relPath: string): Promise<string>;
  /**
   * ★ T3.3（Q-B2）新增：播放定位的**来源类型自报**。
   *
   * - 由 Provider **自己**声明，与 `resolveUrl()` 同源 —— 上层**禁止**回头用
   *   `source.kind` 反推（`kind` 是扫描口径，`type` 是播放口径，两者不等价）。
   * - 返回**开放 string**（契约 `PlayableLocation.type` 亦为开放 string，**不是 enum**）：
   *   `local_file` / `webdav` / `network` / `stream` / `unknown`；
   *   新的来源形态**直接返回新字符串即可**，不需要改这里、不需要改契约。
   * - 契约 `PlayableLocation.type` 的**唯一来源**就是本方法（T3.3 · IPC-2 / D-IPC-D）。
   */
  locationType(): string;
  /**
   * ★ S6-3 新增：上次 `list()` 是否**不完整**（有目录没枚举成功）。
   *
   * ★★ 调用方据此**关闭整个 missing 判定**（设计 §2.4）：
   *     `partial = true` → 本轮一条 `missing_since` 都不写。
   *     可选实现 —— 缺省视为"完整"。
   */
  lastListPartial?(): boolean;
  /**
   * ★ S6-3 新增：枚举失败的目录（相对库根）。供日志与 UI 提示。
   * 可选实现 —— 缺省为空数组。
   */
  failedPaths?(): readonly string[];
}

/**
 * ★ 有效探测档位 = Provider 自报档位 **∩** Range 能力
 *
 * `header_only` 只有在 `supportsRange() === true` 时才成立；否则必须降到
 * `metadata_only`（**0 字节**）—— 绝不许因为"反正 header_only 也读不多"就放行，
 * 因为不支持 Range 的服务器会把 GET 变成**整文件下载**。
 *
 * ★ 本函数只会**降级**，永远不可能升级到 `full`。
 */
export function effectiveProbeMode(p: StorageProvider): ProbeMode {
  if (p.probeMode() === 'header_only' && !p.supportsRange()) return 'metadata_only';
  return p.probeMode();
}

// ------------------------------------------------------------------ 本地源

export interface LocalProviderOptions {
  sourceId: number;
  libraryId: number;
}

/**
 * 本地文件系统 Provider（S4 全量实现）
 *
 * 用 `withFileTypes` 减少一次 stat；目录递归深度默认 6（防挂载盘软链环）。
 */
export class LocalProvider implements StorageProvider {
  readonly kind: SourceKind = 'local';
  private readonly sourceId: number;
  private readonly libraryId: number;
  /** 挂载盘标记：即使表现为本地盘，也必须降级探测 */
  private readonly remoteMount: boolean;

  constructor(opts: LocalProviderOptions & { remoteMount?: boolean } = { sourceId: 0, libraryId: 0 }) {
    this.sourceId = opts.sourceId;
    this.libraryId = opts.libraryId;
    this.remoteMount = opts.remoteMount ?? false;
  }

  probeMode(): ProbeMode {
    // ★ 挂载盘看起来是本地盘，但读文件 = 实际下载
    return this.remoteMount ? 'metadata_only' : 'full';
  }

  hasReliableMtime(): boolean {
    return true;
  }

  maxConcurrency(): number {
    return this.remoteMount ? 2 : 8;
  }

  // ---- S6-1：区间读取 / 播放定位 ----

  /**
   * 本地文件系统**天然支持**随机读 → `true`。
   *
   * ⚠️ 注意 `supportsRange()` 说的是**能力**，不是**策略**：
   * 挂载盘这里也是 `true`，但它的 `probeMode()` 是 `metadata_only`，
   * 探测层看的是 `effectiveProbeMode()`，不会因为"能随机读"就去读 8MB。
   */
  supportsRange(): boolean {
    return true;
  }

  /**
   * 本地文件系统**天然支持**随机读 → `'supported'`。
   *
   * ⚠️ 注意这是**能力**，不是**策略**（ADR-0017「能力 ≠ 策略」）：
   * 挂载盘这里同样是 `'supported'`，但它的 `probeMode()` 是 `metadata_only`，
   * 探测层看的是 `effectiveProbeMode()`，不会因为"能随机读"就去读 8MB。
   */
  rangeCapability(): RangeCapability {
    return 'supported';
  }

  /** 本地盘读文件不经过网络 → 不限 */
  probeMaxBytes(): number | null {
    return null;
  }

  async readRange(
    rootPath: string,
    relPath: string,
    from: number,
    to: number,
  ): Promise<Uint8Array> {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from) {
      throw new Error(`readRange 参数非法：from=${from} to=${to}（应为 0 <= from <= to 的整数）`);
    }

    const fh = await open(absOf(rootPath, relPath), 'r');
    try {
      const st = await fh.stat();
      const start = Math.min(from, st.size);
      const end = Math.min(to + 1, st.size); // 闭区间 → 半开
      const len = Math.max(0, end - start);
      if (len === 0) return new Uint8Array(0);

      const buf = Buffer.alloc(len);
      let done = 0;
      while (done < len) {
        const r = await fh.read(buf, done, len - done, start + done);
        if (r.bytesRead === 0) break; // EOF
        done += r.bytesRead;
      }
      return new Uint8Array(buf.subarray(0, done));
    } finally {
      await fh.close();
    }
  }

  async resolveUrl(rootPath: string, relPath: string): Promise<string> {
    return pathToFileURL(absOf(rootPath, relPath)).href;
  }

  locationType(): string {
    // ★ T3.3 · IPC-8：一期本地源**只**产出 local_file
    return 'local_file';
  }

  async list(rootPath: string, opts: ListOptions = {}): Promise<RawEntry[]> {
    const maxDepth = opts.maxDepth ?? 6;
    const out: RawEntry[] = [];

    const walk = async (absDir: string, relDir: string, depth: number): Promise<void> => {
      if (depth > maxDepth) return;
      if (opts.signal?.aborted) return;

      let dirents;
      try {
        dirents = await readdir(absDir, { withFileTypes: true });
      } catch (err) {
        // ★ 目录不可读 ≠ 源离线：只跳过这个目录，不中止整个扫描
        return;
      }

      // 跳过标记：.nomedia / .ignore 出现则整棵跳过
      if (dirents.some((d) => d.name === '.nomedia' || d.name === '.ignore')) return;

      for (const d of dirents) {
        if (opts.signal?.aborted) return;
        if (SKIP_DIRS.has(d.name)) continue;

        const rel = relDir ? `${relDir}/${d.name}` : d.name;

        if (d.isDirectory()) {
          await walk(join(absDir, d.name), rel, depth + 1);
          continue;
        }
        if (!d.isFile()) continue;

        const ext = extOf(d.name);
        if (!MEDIA_ENTRY_EXT.has(ext)) continue; // ★ S6-5：含 .strm（Q-ae）

        let st;
        try {
          st = await stat(join(absDir, d.name));
        } catch {
          continue; // 单文件 stat 失败 → 跳过，不中断
        }

        out.push({
          sourceId: this.sourceId,
          libraryId: this.libraryId,
          rootPath,
          relPath: rel,
          fileName: d.name,
          ext,
          sizeBytes: st.size,
          mtimeSec: Math.floor(st.mtimeMs / 1000),
          depth,
          suspects: suspectsOf(d.name, st.size),
        });
      }
    };

    try {
      const rootStat = await stat(rootPath);
      if (!rootStat.isDirectory()) {
        throw new SourceUnreachableError(`库根路径不是目录：${rootPath}`);
      }
    } catch (err) {
      if (err instanceof SourceUnreachableError) throw err;
      // ★ 根都读不到 = 源离线 → 抛错让上层中止（一条 missing 都不标）
      throw new SourceUnreachableError(`无法访问库根路径：${rootPath}（${(err as Error).message}）`);
    }

    await walk(rootPath, '', 0);
    return out;
  }


  async stat(rootPath: string, relPath: string): Promise<FileStat | null> {
    try {
      const st = await stat(absOf(rootPath, relPath));
      return { sizeBytes: st.size, mtimeSec: Math.floor(st.mtimeMs / 1000) };
    } catch {
      return null;
    }
  }
}

// -------------------------------------------------------------- WebDAV 源

/**
 * WebDAV Provider（**S6 实现**）
 *
 * 现在只保证**接口兼容**：能实例化、能问到探测能力。
 * ★ `probeMode()` 已经写好并返回 `header_only` ——
 *   这是"远程源不得完整探测"这条规则在接口层的落点，不依赖实现完成。
 *
 * 115 第一阶段走这里（D-016）：`kind='webdav'`，`config.driver='115'`。
 */
/** `WebDavProvider` 的构造参数 */
export interface WebDavProviderOptions {
  sourceId: number;
  libraryId: number;
  /** 形如 `http://host:8080/dav`，末尾不带 `/` */
  baseUrl: string;
  /** ★ 只用于日志 / 默认档位 / quirk 白名单，**不得**改变请求逻辑（ADR-0006） */
  driver?: string;
  /** Basic 认证。★ 密码来自凭据管理器，不落库 */
  auth?: { username: string; password: string } | null;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

/**
 * WebDAV Provider（**S6-3：`list` / `stat` 已实现**）
 *
 * ★ 只消费标准 WebDAV 语义（PROPFIND / GET / Basic），
 *   115 只是"用户已搭好的一个 WebDAV 端点"（ADR-0006）。
 *
 * ★★ 三条不能破的规矩：
 *   1. 根路径不可达 → **抛 `SourceUnreachableError`**（绝不返回空数组 ——
 *      空数组会被当成"目录真的是空的"→ 全库标 missing，见设计 §2.4）
 *   2. 单个子目录失败 → **不中断**，记 `partial`，其它目录照常入库
 *   3. `partial = true` 时，调用方**不得**标记任何 missing
 */
export class WebDavProvider implements StorageProvider {
  readonly kind: SourceKind = 'webdav';
  private readonly opts: WebDavProviderOptions;
  private readonly cfg: DavConfig;

  /** ★ 本轮实测到的 Range 能力。**只存在内存**（Q-aj：判定绝不落库） */
  private range: RangeCapability = 'unknown';
  /** 上一轮 `list()` 失败掉的目录（相对库根） */
  private failed: string[] = [];

  constructor(opts: WebDavProviderOptions = { sourceId: 0, libraryId: 0, baseUrl: '' }) {
    this.opts = opts;
    this.cfg = {
      baseUrl: opts.baseUrl,
      auth: opts.auth ?? null,
      timeoutMs: opts.timeoutMs ?? (opts.driver === '115' ? 60_000 : 30_000),
      headers: opts.headers,
    };
  }

  /** Verify that the configured WebDAV base URL is an authenticated readable collection. */
  async verifyConnection(): Promise<void> {
    const resources = await propfind(this.cfg, this.cfg.baseUrl, 0);
    const requested = new URL(this.cfg.baseUrl);
    const sameCollection = (href: string): boolean => {
      try {
        const returned = new URL(href);
        const path = (value: URL) => decodeURIComponent(value.pathname).replace(/\/+$/, '') || '/';
        return returned.origin === requested.origin && !returned.username && !returned.password &&
          !returned.search && !returned.hash && path(returned) === path(requested);
      } catch { return false; }
    };
    if (!resources.some((resource) => resource.isDirectory && sameCollection(resource.href))) {
      throw new DavError('notfound', 'WebDAV 地址未指向可读取的目录', 404);
    }
  }

  probeMode(): ProbeMode {
    // ★ 永远不允许 full：读文件走网络
    return 'header_only';
  }

  hasReliableMtime(): boolean {
    return false; // WebDAV 的 mtime 可能是"上传时间"，只看 size 更稳
  }

  maxConcurrency(): number {
    // 115 经网关更容易被限流 → 压到 2（设计 §6.3 第 2 条）
    return this.opts.driver === '115' ? 2 : 4;
  }

  /**
   * ★ 返回**已测过**的结果；没测过一律 `false`（**宁可少读，不可多读**）。
   *
   * = `rangeCapability() === 'supported'`。保留这个布尔是为了不破坏既有调用方
   * （`effectiveProbeMode` / 验收脚本），语义与 S6-1 完全一致。
   *
   * 每轮扫描开头调用 `detectRange()` 测一次（设计 §3.3）。
   * 在测到"支持"之前，`effectiveProbeMode()` 会把本源降到 `metadata_only`（0 字节）。
   */
  supportsRange(): boolean {
    return this.range === 'supported';
  }

  /** ★ 三态（Q-al）。`unknown` 表示"还没测 / 这次没测出来"，下轮可再测 */
  rangeCapability(): RangeCapability {
    return this.range;
  }

  /**
   * ★ 每轮首测：探测服务端是否支持 Range（**只读 1 字节，且不读响应体**）。
   *
   * ★★ 生命周期（S6-5 核对结论）：**调用者 = 服务层**（`service/scan_service.ts`）。
   *   - ✅ 服务层在 `runScan()` **之前**调一次
   *   - ❌ `WebDavProvider.list()` **绝不**触发探测（枚举不该有副产品请求）
   *   - ❌ `pipeline` 不调（它不知道 Range 是什么）
   *
   * @param sampleRelPath 用来测的文件（相对**库根**）。
   *   ★ 不传时本方法会**自己挑一个真实文件**：拿目录去 GET，多数服务端回 200
   *     且没有 `Content-Range` —— 那会被误判成"不支持 Range"，
   *     把整个源永久降到 0 字节探测（**静默重罚**，比慢严重得多）。
   * @returns 本轮实测结论。`'unknown'` = 这次没测出来（网络失败/无样本），下轮可再测
   */
  async detectRange(rootPath: string, sampleRelPath?: string): Promise<RangeCapability> {
    let sample: string | null = sampleRelPath ?? null;
    if (sample === null) sample = await this.pickSampleFile(rootPath);
    if (sample === null) {
      // 连样本都找不到（空库 / 枚举失败）→ 保持 unknown，下轮再试
      this.range = 'unknown';
      return this.range;
    }
    this.range = await detectRangeSupport(this.cfg, davUrl(this.cfg.baseUrl, rootPath, sample));
    return this.range;
  }

  /**
   * ★ 挑一个**真实文件**当 Range 探测的样本（最多下钻 3 层）。
   *
   * ★★ 为什么不直接拿库根去 GET：多数服务端对 collection 的 GET 返回
   *   `200` + 目录列表（**没有 `Content-Range`**）—— 那会被判成 `unsupported`，
   *   整个源永久降到 `metadata_only`（0 字节探测）。这是一次误判换来的**静默重罚**，
   *   比多花两次 PROPFIND 严重得多。
   */
  private async pickSampleFile(rootPath: string, maxDepth = 3): Promise<string | null> {
    let relDir = '';
    for (let d = 0; d < maxDepth; d += 1) {
      let kids: DavResource[];
      try {
        const directoryUrl = davUrl(this.cfg.baseUrl, rootPath, relDir);
        kids = (await propfind(this.cfg, directoryUrl, 1)).map(k => ({ ...k, displayName: davChildName(k.href, directoryUrl) }));
      } catch {
        return null;
      }
      const file = kids.find((k) => !k.isDirectory);
      if (file) return relDir ? `${relDir}/${file.displayName}` : file.displayName;
      const sub = kids.find((k) => k.isDirectory);
      if (!sub) return null;
      relDir = relDir ? `${relDir}/${sub.displayName}` : sub.displayName;
    }
    return null;
  }

  probeMaxBytes(): number {
    return REMOTE_PROBE_BYTES;
  }

  /** ★ 上次枚举是否不完整 */
  lastListPartial(): boolean {
    return this.failed.length > 0;
  }

  /** ★ 上次枚举失败的目录（相对库根） */
  failedPaths(): readonly string[] {
    return this.failed;
  }

  /**
   * 递归枚举。**逐层 PROPFIND Depth:1**（不用 infinity —— 网关普遍 403）。
   *
   * @param rootPath 库根，相对 `baseUrl`（如 `/影视/电影`）
   */
  private async listBatch(rootPath: string, batch: NonNullable<ListOptions['batch']>): Promise<RawEntry[]> {
    const { cursor } = batch;
    const out: RawEntry[] = [];
    this.failed = [];
    delete cursor.errorStatus;
    delete cursor.retryAfterMs;
    let requests = 0;
    const started = Date.now();
    const visited = new Set(cursor.visited);
    while (out.length < batch.maxFiles) {
      const ready = cursor.pending.splice(0, batch.maxFiles - out.length);
      out.push(...ready.map(entry => toRawEntry(this.opts, rootPath, entry)));
      if (out.length >= batch.maxFiles || !cursor.directories.length || requests >= batch.maxDirectories || Date.now() - started > 90_000) break;
      const dir = cursor.directories[0];
      if (requests) await new Promise(resolve => setTimeout(resolve, batch.requestDelayMs));
      requests++;
      try {
        const url = davUrl(this.cfg.baseUrl, rootPath, dir.path);
        const tree = await propfindTree(this.cfg, url);
        if (!tree.self?.isDirectory) throw new DavError('notfound', '扫描目录不存在', 404);
        // Validate the entire response before advancing the checkpoint.
        const children = tree.children.map(c => ({ ...c, displayName: davChildName(c.href, url) }));
        cursor.directories.shift();
        cursor.totalDirectories++;
        if (children.some(c => c.displayName === '.nomedia' || c.displayName === '.ignore')) continue;
        for (const child of children) {
          if (SKIP_DIRS.has(child.displayName)) continue;
          const rel = dir.path ? `${dir.path}/${child.displayName}` : child.displayName;
          if (child.isDirectory) {
            if (!visited.has(rel)) {
              visited.add(rel);
              cursor.visited.push(rel);
              cursor.directories.push({ path: rel, depth: dir.depth + 1 });
            }
          } else {
            const ext = extOf(child.displayName);
            if (!MEDIA_ENTRY_EXT.has(ext)) continue;
            cursor.pending.push({ relPath: rel, fileName: child.displayName, ext,
              sizeBytes: child.sizeBytes ?? 0, mtimeSec: child.mtimeSec, depth: dir.depth,
              suspects: suspectsOf(child.displayName, child.sizeBytes ?? 0) });
          }
        }
      } catch (err) {
        this.failed.push(dir.path || '.');
        cursor.errorStatus = err instanceof DavError ? err.status : null;
        cursor.retryAfterMs = err instanceof DavError ? err.retryAfterMs : undefined;
        // Stop the entire source on any error; do not hammer sibling directories.
        break;
      }
    }
    cursor.totalFiles += out.length;
    cursor.complete = !cursor.pending.length && !cursor.directories.length;
    return out;
  }

  async list(rootPath: string, opts: ListOptions = {}): Promise<RawEntry[]> {
    if (opts.batch) return this.listBatch(rootPath, opts.batch);
    const maxDepth = opts.maxDepth ?? 6;
    const out: RawEntry[] = [];
    this.failed = [];

    const rootUrl = davUrl(this.cfg.baseUrl, rootPath);
    const walk = async (relDir: string, depth: number): Promise<DirStat> => {
      if (depth > maxDepth || opts.signal?.aborted) return emptyStat();

      // ★ ① 短路检查（仅当编排层要求采集 etag；默认不发这次请求）
      if (opts.dirEtagProbe) {
        try {
          const head = await propfind(this.cfg, davUrl(this.cfg.baseUrl, rootPath, relDir), 0);
          const h = head[0];
          const replay = opts.dirSnapshot?.(relDir, h?.etag ?? null, h?.mtimeSec ?? null);
          // ★ 空数组也要短路（空目录就该短路）→ 判 `!== undefined`，不能判 length
          if (replay !== undefined) {
            for (const e of replay) out.push(toRawEntry(this.opts, rootPath, e));
            return statOf(replay, h?.etag ?? null, h?.mtimeSec ?? null);
          }
        } catch {
          // ★ 采集失败 → 当"没命中"，走正常下钻。**不算 partial**（目录本身还没开始枚举）
        }
      }

      // ★ ② 正常下钻（Depth:1 一次拿到 self + children，不额外发请求）
      let self: DavResource | null = null;
      let children: DavResource[];
      try {
        const tree = await propfindTree(this.cfg, davUrl(this.cfg.baseUrl, rootPath, relDir));
        self = tree.self;
        children = [];
        for (const child of tree.children) {
          try {
            children.push({ ...child, displayName: davChildName(child.href, davUrl(this.cfg.baseUrl, rootPath, relDir)) });
          } catch {
            // Incomplete enumeration must never trigger missing-file marking.
            this.failed.push(relDir || '.');
          }
        }
      } catch (err) {
        // 单目录失败 → 记 partial，**不中断**整轮（设计 §2.4）
        this.failed.push(relDir === '' ? '.' : relDir);
        throw err instanceof DavError ? err : new Error(String(err));
      }

      // .nomedia / .ignore → 整棵跳过（与 LocalProvider 完全一致）
      if (children.some((c) => c.displayName === '.nomedia' || c.displayName === '.ignore')) {
        return emptyStat();
      }

      const mine: DirReplayEntry[] = [];
      const dirs: DavResource[] = [];
      for (const c of children) {
        if (opts.signal?.aborted) break;
        if (SKIP_DIRS.has(c.displayName)) continue;

        const rel = relDir ? `${relDir}/${c.displayName}` : c.displayName;
        if (c.isDirectory) {
          dirs.push(c);
          continue;
        }
        const ext = extOf(c.displayName);
        if (!MEDIA_ENTRY_EXT.has(ext)) continue; // ★ S6-5：含 .strm（Q-ae）

        const e: DirReplayEntry = {
          relPath: rel,
          fileName: c.displayName,
          ext,
          sizeBytes: c.sizeBytes ?? 0,
          mtimeSec: c.mtimeSec,
          depth,
          suspects: suspectsOf(c.displayName, c.sizeBytes ?? 0),
        };
        mine.push(e);
        out.push(toRawEntry(this.opts, rootPath, e));
      }

      const subs: DirStat[] = [];
      for (const d of dirs) {
        const rel = relDir ? `${relDir}/${d.displayName}` : d.displayName;
        try {
          subs.push(await walk(rel, depth + 1));
        } catch {
          // ★ 子目录失败已记进 failed，继续枚举兄弟目录
        }
      }

      // ★ ③ 回报本目录统计（★ 只有**真正下钻**才会走到这里）
      const entries = [...mine, ...subs.flatMap((s) => s.entries)];
      const stat: DirStat = {
        etag: self?.etag ?? null,
        mtimeSec: self?.mtimeSec ?? null,
        childCount: children.length,
        videoCount: entries.length,
        sizeSum: entries.reduce((a, b) => a + b.sizeBytes, 0),
        entries,
      };
      opts.onDir?.(relDir, stat);
      return stat;
    };

    // ★★ 根读不到 = 源离线 → 抛 SourceUnreachableError（一条 missing 都不标）
    try {
      const root = await propfind(this.cfg, rootUrl, 0);
      if (root.length === 0 || !root[0]?.isDirectory) {
        throw new SourceUnreachableError(`库根不是目录或不存在：${rootPath}`);
      }
    } catch (err) {
      if (err instanceof SourceUnreachableError) throw err;
      const d = err as DavError;
      const reason = d instanceof DavError
        ? describeDavError(d, this.opts.driver)
        : (err as Error).message;
      throw new SourceUnreachableError(`WebDAV 源不可达（${rootPath}）：${reason}`);
    }

    try {
      await walk('', 0);
    } catch {
      // 库根的直接子项都没拿到 → partial=true，返回已收集到的（可能为空）
    }
    return out;
  }

  /** PROPFIND Depth:0。文件不存在 → null（**不抛** —— 单文件缺失不是源离线） */
  async stat(rootPath: string, relPath: string): Promise<FileStat | null> {
    try {
      const res = await propfind(this.cfg, davUrl(this.cfg.baseUrl, rootPath, relPath), 0);
      const first = res[0];
      if (!first) return null;
      return { sizeBytes: first.sizeBytes ?? 0, mtimeSec: first.mtimeSec };
    } catch (err) {
      if (err instanceof DavError && err.kind === 'notfound') return null;
      throw err;
    }
  }

  /**
   * ★ S6-5：区间读取（`GET` + `Range`）。**只给探测层用**。
   *
   * ★★ 三道闸（"远程源不得下载整个文件"在接口层的最后一关）：
   *   1. 未实测到 `supported` → **直接抛错**。此时服务端可能忽略 Range，
   *      发 GET 会把整个文件灌进来（设计 §4.1 明令禁止）
   *   2. 超过 `probeMaxBytes()`（8MB 硬上限）→ **抛错**，绝不"读多一点"
   *   3. 非 `206` → `expectStatus` 在读 body **之前**拦掉，字节根本不进内存
   */
  async readRange(
    rootPath: string,
    relPath: string,
    from: number,
    to: number,
  ): Promise<Uint8Array> {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from) {
      throw new Error(`readRange 参数非法：from=${from} to=${to}（应为 0 <= from <= to 的整数）`);
    }

    // ★★ 闸门 1：没测过 / 测出来不支持 → 拒绝
    if (this.range !== 'supported') {
      throw new Error(
        `readRange 被拒绝：本源 Range 能力为 '${this.range}'（只有 'supported' 才允许区间读取，` +
        `否则服务端可能回 200 全量 = 下载整个文件）`,
      );
    }

    // ★★ 闸门 2：8MB 硬上限
    const cap = this.probeMaxBytes();
    const len = to - from + 1;
    if (cap !== null && len > cap) {
      throw new Error(
        `readRange 超出探测上限：请求 ${len} 字节 > ${cap} 字节（REMOTE_PROBE_BYTES 是硬上限）`,
      );
    }

    const url = davUrl(this.cfg.baseUrl, rootPath, relPath);
    try {
      return await davGetRange(this.cfg, url, from, to);
    } catch (err) {
      if (err instanceof DavError) {
        throw new Error(`Range 读取失败（${relPath}）：${describeDavError(err, this.opts.driver)}`);
      }
      throw err;
    }
  }

  /** ★ S6-5：可访问定位串（播放层消费；Scanner / Probe 不关心内容） */
  async resolveUrl(rootPath: string, relPath: string): Promise<string> {
    return davUrl(this.cfg.baseUrl, rootPath, relPath);
  }

  /** ★ T3.3 · Q-B2：播放定位来源类型（自报，不由 source.kind 推导） */
  locationType(): string {
    return 'webdav';
  }

  /** 115 的接入标记，供日志与后续驱动分支使用 */
  get driver(): string | undefined {
    return this.opts.driver;
  }
}

// ------------------------------------------------------------------ 工具

/**
 * 库根 + 相对路径 → 绝对路径。
 *
 * ★ `relPath` 必须是**相对**的且**不能越出库根** —— 它是 `(source_id, rel_path)`
 * 幂等锚点的一半，被污染会产生"指向库外文件"的记录。
 */
export function absOf(rootPath: string, relPath: string): string {
  if (relPath.startsWith('/') || relPath.includes('\0')) {
    throw new Error(`relPath 非法（必须是相对路径）：${relPath}`);
  }
  if (relPath.split('/').includes('..')) {
    throw new Error(`relPath 非法（不得越出库根）：${relPath}`);
  }
  return join(rootPath, relPath.split('/').join(sep));
}

/** 视频扩展名白名单（**真·视频**，Scanner 过滤用） */
export const VIDEO_EXT = new Set([
  'mkv', 'mp4', 'm2ts', 'ts', 'avi', 'rmvb', 'rm', 'mov', 'webm', 'iso',
]);

/**
 * ★ S6-5（Q-ae）：**媒体入口**扩展名 = 真视频 **+ `.strm`**。
 *
 * ★ 为什么 `.strm` 要单独一套集合：它是一个**文本文件**（内容是一个 URL），
 *   不是视频。`VIDEO_EXT` 的语义是"能被 ffprobe 探测的视频"，混进去会让
 *   探测层误以为可以读它 —— 而"读 `.strm` 的内容"正是 Q-ae 明令禁止的
 *   （解析内部 URL = 开始理解私有协议，与 ADR-0006 冲突）。
 *
 * 所以：枚举用 `MEDIA_ENTRY_EXT`（认它是媒体入口），探测用 `VIDEO_EXT`（它不是视频）。
 */
export const MEDIA_ENTRY_EXT = new Set([...VIDEO_EXT, 'strm']);

/** ★ S6-5：`.strm` 判断（探测层据此强制 0 字节） */
export function isStrmEntry(ext: string): boolean {
  return ext === 'strm';
}

/** 系统 / 垃圾目录 */
const SKIP_DIRS = new Set([
  '$RECYCLE.BIN', 'System Volume Information', '.git', 'node_modules',
  '@eaDir', '.DS_Store', '__MACOSX', '.Trash-1000',
]);

// ------------------------------------------- S6-4：短路回放 / 目录统计（纯函数）

/** 回放条目 → RawEntry（★ `sourceId` / `libraryId` / `rootPath` 由**当前上下文**补） */
function toRawEntry(
  opts: WebDavProviderOptions,
  rootPath: string,
  e: DirReplayEntry,
): RawEntry {
  return {
    sourceId: opts.sourceId,
    libraryId: opts.libraryId,
    rootPath,
    relPath: e.relPath,
    fileName: e.fileName,
    ext: e.ext,
    sizeBytes: e.sizeBytes,
    mtimeSec: e.mtimeSec,
    depth: e.depth,
    suspects: [...e.suspects],
  };
}

function emptyStat(): DirStat {
  return { etag: null, mtimeSec: null, childCount: 0, videoCount: 0, sizeSum: 0, entries: [] };
}

/** 短路命中时的统计（★ 不会触发 `onDir` —— 没下钻就不该更新缓存） */
function statOf(
  replay: readonly DirReplayEntry[],
  etag: string | null,
  mtimeSec: number | null,
): DirStat {
  return {
    etag,
    mtimeSec,
    childCount: replay.length,
    videoCount: replay.length,
    sizeSum: replay.reduce((a, b) => a + b.sizeBytes, 0),
    entries: replay.map((e) => ({ ...e })),
  };
}

export function extOf(fileName: string): string {
  const i = fileName.lastIndexOf('.');
  return i <= 0 ? '' : fileName.slice(i + 1).toLowerCase();
}

/** 可疑文件判定：样片 / 花絮 / 超大 —— 只标记不丢弃 */
export function suspectsOf(
  fileName: string,
  sizeBytes: number,
): ('sample' | 'trailer' | 'oversize')[] {
  const out: ('sample' | 'trailer' | 'oversize')[] = [];
  const lower = fileName.toLowerCase();
  if (lower.includes('sample') || lower.includes('trailer') || lower.includes('预览')) {
    out.push(lower.includes('trailer') ? 'trailer' : 'sample');
  }
  // ★ S6-5：`.strm` 是几十字节的文本指针，**体积完全没有意义** ——
  //   按"小于 100MB = 样片"判会把它标成 sample，语义上完全不对（它不是样片，是入口）。
  if (extOf(fileName) === 'strm') return out;
  // 小于 100MB 的视频大概率不是正片
  if (sizeBytes > 0 && sizeBytes < 100 * 1024 * 1024) out.push('sample');
  if (sizeBytes > 120 * 1024 * 1024 * 1024) out.push('oversize');
  return out;
}
