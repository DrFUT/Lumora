/**
 * Service · 扫描编排层（S6-4）
 *
 * ★★ 本文件的定位（用户 2026-09-27 裁决 Q-aq）：
 *   它**既不属于 `scanner` 也不属于 `repository`** —— 是两者之上的**编排层**。
 *
 * 职责边界：
 *   ✅ L0 身份指纹比对（变了 → 清缓存 + 强制全量）
 *   ✅ 构造短路回调（`dirSnapshot`）与写缓存回调（`onDir`）→ **注入**给 Provider
 *   ✅ 调用 `runScan()`（枚举 / 解析 / 探测 / 归并 / 落库全在里面，**一行不改**）
 *   ❌ 不做枚举（Provider 的事）
 *   ❌ 不做解析 / 探测 / 归并 / 落库（pipeline + repository 的事）
 *
 * ★★ "Scanner 不感知 dir_cache" 是怎么兑现的：
 *   `scanner/**` 里**没有**任何缓存模块的名字。Provider 只拿到**两个函数**，
 *   它调用它们、拿到结果，但不知道背后是数据库还是别的什么（控制反转）。
 *   缓存读写全部发生在本文件，而本文件不在 `scanner/` 下。
 *
 * ★★ 根路径纪律：**所有进 dir_cache 的键必须经 `dirKey()`**。
 *   `pipeline.dirOf()` 用 `'.'` 表示根 —— 它服务于 Matcher 的 directory 策略，
 *   ★ **本文件绝不使用它**，否则同一目录会产出 `''` 与 `'.'` 两行缓存。
 *
 * 对应：docs/S6-4_CACHE_INTEGRATION.md（Q-am ~ Q-aq 裁决）
 * 依赖：0004_webdav.sql（dir_cache）/ 0006_cache_hit.sql（cache_hit_at）
 */

import type { Db } from '../repository/db.ts';
import { now } from '../repository/db.ts';
import {
  dirKey, checkFingerprint, clearDirCache, trustDirEtag, getDirCache, readSubtree,
  isExpired, computeExpiresAt, upsertDirCache, touchCacheHit, writeRangeCapability,
} from '../repository/dir_cache.ts';
import type { DirReplayEntry, RangeCapability } from '../repository/types.ts';
import { runScan } from '../scanner/pipeline.ts';
import type { RunScanOptions, LibraryRef } from '../scanner/pipeline.ts';
import type { ListOptions, StorageProvider } from '../scanner/provider.ts';
import { effectiveProbeMode } from '../scanner/provider.ts';
import type { ProbeMode } from '../scanner/types.ts';
import type { ScanOutcome } from '../scanner/types.ts';

// ------------------------------------------------------------------ 入参

export interface ScanServiceOptions {
  db: Db;
  provider: StorageProvider;
  library: LibraryRef;
  /**
   * ★ L0 身份指纹 —— 由**调用方**（上层 Service / UI）算好后传入。
   *
   * 建议：`sha1(kind + '\n' + baseUrl + '\n' + driver + '\n' + rootPath)`
   * ★ 本文件**不负责**定义它的算法（那属于"源怎么连"，不是编排）。
   * 不传 = 跳过 L0 检查（单测 / 本地源场景）。
   */
  fingerprint?: string;
  /** 缓存 TTL（小时）。0 / undefined = 永不过期（Q-ad 默认） */
  cacheTtlHours?: number | null;
  /**
   * ★ S6-5（Q-ak）：扫描前是否**实测** Range 能力。默认 **true**。
   *
   * ★ 生命周期（用户 2026-09-27 核对）：
   *   - **调用者 = 本服务层**（`scanLibrary`），在 `runScan()` **之前**调一次
   *   - Provider **只提供**能力检测（`detectRange`），不自己触发、不写库
   *   - ❌ `WebDavProvider.list()` **绝不**触发探测（枚举不该有副产品请求）
   *   - ❌ `pipeline` 不调（它不该知道 Range 是什么）
   *
   * 关掉它 = 本轮拿不到 `supported` → 有效档位降到 `metadata_only`（0 字节探测）。
   */
  detectRange?: boolean;
  /** 透传给 `runScan()` */
  probe?: boolean;
  detectMoved?: boolean;
  match?: boolean;
  probeTimeoutMs?: number;
  onProgress?: (done: number, total: number) => void;
  batch?: ListOptions['batch'];
}

export interface ScanServiceResult {
  outcome: ScanOutcome;
  /** L0 指纹比对结果（未传 fingerprint 时为 null） */
  fingerprint: 'first' | 'same' | 'changed' | null;
  /** 是否启用了短路（= `trustDirEtag`，★ Q-aa 默认 false） */
  shortCircuit: boolean;
  /** 本轮写入缓存的目录数 */
  dirsCached: number;
  /** 本轮短路命中的目录数 */
  dirsReplayed: number;
  /**
   * ★ S6-5：本轮**实测**的 Range 能力（`null` = 本源没有能力检测入口，如本地盘）。
   *
   * ★ 这是**内存实测值**，与库里 `source.range_capability` 的展示值无关（Q-aj）。
   */
  rangeCapability: RangeCapability | null;
  /** ★ S6-5：本轮生效的探测档位（= 自报档位 ∩ Range 能力） */
  probeMode: ProbeMode;
}

/**
 * ★ 取出 Provider 的 Range 能力检测入口（**可选能力**，本地盘没有）。
 *
 * 用结构化探测而不是 `instanceof`：服务层不该认识具体的 Provider 类。
 */
function rangeDetectorOf(
  provider: StorageProvider,
): ((rootPath: string, sampleRelPath?: string) => Promise<RangeCapability>) | null {
  const f = (provider as unknown as {
    detectRange?: (rootPath: string, sampleRelPath?: string) => Promise<RangeCapability>;
  }).detectRange;
  return typeof f === 'function' ? f.bind(provider) : null;
}

// ------------------------------------------------------------------ 主入口

/**
 * 扫描一个库（**编排入口**）。
 *
 * ★ 调用方应当用本函数，而不是直接调 `runScan()` ——
 *   只有走这里，目录缓存才会生效。
 */
export async function scanLibrary(
  opts: ScanServiceOptions,
): Promise<ScanServiceResult> {
  const { db, provider, library } = opts;
  const sourceId = library.sourceId;

  /* ---------- L0 身份指纹：变了 → 缓存全废 ---------- */
  let fp: ScanServiceResult['fingerprint'] = null;
  if (opts.fingerprint) {
    fp = checkFingerprint(db, sourceId, opts.fingerprint);
    if (fp === 'changed') {
      // ★ 端点换了（改 baseUrl / driver / rootPath）→ 旧缓存全部作废
      clearDirCache(db, sourceId);
    }
  }

  /* ---------- S6-5-2：Range 能力实测（★ 服务层是唯一调用者） ---------- */
  //
  // ★★ 顺序很关键：必须在 `runScan()` **之前** —— 有效探测档位依赖这次实测结果。
  //   放在 runScan 之后的话，本轮所有文件都已经按降级档位（0 字节）处理完了。
  //
  // ★ Q-aj=C：判定只走**内存**；这里顺手把结论写进 `source.range_capability`
  //   是**仅供展示**，下一轮判定仍然重新实测，绝不读库里的值。
  let rangeCap: RangeCapability | null = null;
  const detector = rangeDetectorOf(provider);
  if (detector && opts.detectRange !== false) {
    try {
      rangeCap = await detector(library.rootPath);
      writeRangeCapability(db, sourceId, rangeCap);
    } catch {
      // ★ 实测失败不得阻塞扫描 —— 保持 null，档位自然降级到 metadata_only
      rangeCap = null;
    }
  }

  /* ---------- S6-5-1：有效探测档位（★ 接入点是**服务层**，不是 Provider） ---------- */
  //
  // ★★ 为什么不能让 Provider / pipeline 自己算：
  //   `effectiveProbeMode()` 依赖"本轮实测到的 Range 能力"，而实测只有本层知道何时发生。
  //   Provider 自己算 → 它得先触发探测（那就变成 list() 里偷跑请求 ✗）；
  //   pipeline 自己算 → 它拿到的 provider 可能还没测过，永远得到降级档位。
  const probeMode = effectiveProbeMode(provider);

  /* ---------- 短路开关（★ Q-aa：默认 false） ---------- */
  const trust = trustDirEtag(db, sourceId);

  let dirsCached = 0;
  let dirsReplayed = 0;

  /* ---------- 构造回调（★ 缓存逻辑全部在这里，Provider 看不见） ---------- */

  const listOptions: ListOptions = {
    batch: opts.batch,
    // ★ 只有 trust 时才发那次 Depth:0 —— 默认 false，行为与 S6-3 完全一致
    dirEtagProbe: trust,

    dirSnapshot: trust
      ? (relDir, etag): readonly DirReplayEntry[] | undefined => {
          const key = dirKey(relDir); // ★★ 统一根表示
          const row = getDirCache(db, sourceId, key);
          if (!row || isExpired(row)) return undefined;
          // ★ etag 缺失或不一致 → 不短路（宁可多请求一次，不可漏数据）
          if (etag === null || row.etag !== etag) return undefined;
          if (!row.subtree_json) return undefined; // ★ 超限时为 NULL（ADR-0022）→ 不短路

          const entries = readSubtree(db, sourceId, key);
          // ★ Q-ao：记一次**命中**，绝不动 scanned_at
          touchCacheHit(db, sourceId, key);
          dirsReplayed += 1;
          return entries;
        }
      : undefined,

    onDir: (relDir, stat): void => {
      // ★ 只有真正下钻过的目录会走到这里（Provider 保证）
      const scannedAt = now();
      upsertDirCache(db, {
        sourceId,
        relPath: dirKey(relDir), // ★★ 统一根表示
        depth: relDir === '' ? 0 : dirKey(relDir).split('/').length,
        etag: stat.etag,
        lastModified: stat.mtimeSec,
        childCount: stat.childCount,
        videoCount: stat.videoCount,
        sizeSum: stat.sizeSum,
        subtree: stat.entries, // ★ 超过 256KB 时 upsertDirCache 内部写 NULL（ADR-0022）
        scannedAt,
        expiresAt: computeExpiresAt(scannedAt, opts.cacheTtlHours),
      });
      dirsCached += 1;
    },
  };

  /* ---------- 枚举 + 解析 + 探测 + 归并 + 落库（★ runScan 核心逻辑未改） ---------- */
  const outcome = await runScan({
    db,
    provider,
    library,
    listOptions,
    skipMissing: Boolean(opts.batch),
    probeMode, // ★ S6-5-1
    ...(opts.probe !== undefined ? { probe: opts.probe } : {}),
    ...(opts.detectMoved !== undefined ? { detectMoved: opts.detectMoved } : {}),
    ...(opts.match !== undefined ? { match: opts.match } : {}),
    ...(opts.probeTimeoutMs !== undefined ? { probeTimeoutMs: opts.probeTimeoutMs } : {}),
    ...(opts.onProgress ? { onProgress: opts.onProgress } : {}),
  });

  return {
    outcome,
    fingerprint: fp,
    shortCircuit: trust,
    dirsCached,
    dirsReplayed,
    rangeCapability: rangeCap,
    probeMode,
  };
}
