/**
 * 扫描流水线（S5：Scanner + Parser + Probe + **Matcher** + Importer）
 *
 * ★ 分层铁律（2026-09-26 用户确认）：
 *   Scanner → 枚举 + 变更检测      （provider.ts）
 *   Parser  → 文件名解析           （repository/parser.ts，纯函数）
 *   Probe   → 媒体技术信息         （probe.ts）
 *   Matcher → 属于哪部作品         （matcher.ts，**纯判断**）
 *   Importer→ 落库                 （repository/scan.ts + repository/match.ts）
 *   ❌ TMDB / UI **不在本文件里**。S5 只做**本地归并**，不接网络。
 *
 * ★ 源离线：provider.list 抛 `SourceUnreachableError` → 本函数直接抛出，
 *   **一条 missing_since 都不写**（设计 §2.4）。
 */

import { join } from 'node:path';
import type { Db } from '../repository/db.ts';
import { now, tx } from '../repository/db.ts';
import { parseFileName, versionLabelFromTags } from '../repository/parser.ts';
import type { ContentKind, ParsedName } from '../repository/parser.ts';
import {
  upsertScanFile, markMissingExcept, relinkMovedFile, listLibraryFiles,
} from '../repository/scan.ts';
import { markProbeFailed, markProbeSkipped, updateMediaFile } from '../repository/media_file.ts';
import {
  applyMatch, indexAddWork, loadWorkIndex,
} from '../repository/match.ts';
import type { MatchDecision, WorkIndex } from '../repository/match.ts';
import type { MediaFileRow } from '../repository/types.ts';
import type { ProbeMode, ProbeResult, RawEntry, ScanOutcome } from './types.ts';
import { SourceUnreachableError } from './types.ts';
import type { ListOptions, StorageProvider } from './provider.ts';
import { isStrmEntry } from './provider.ts';
import { probeFile, probeRemoteHead, scanExternalSubtitles } from './probe.ts';
import { matchCandidate } from './matcher.ts';

export interface LibraryRef {
  id: number;
  sourceId: number;
  rootPath: string;
  /** 库的 content_kind，给 Parser 作先验 */
  contentKind?: ContentKind | null;
}

export interface RunScanOptions {
  db: Db;
  provider: StorageProvider;
  library: LibraryRef;
  /** 是否跑探测（默认 true） */
  probe?: boolean;
  /** ★ 是否识别"文件被移动/重命名"（默认 true） */
  detectMoved?: boolean;
  /** ★ S5：开启本地归并。默认 **false**（与 S4 行为一致）—— 由服务层显式开启 */
  match?: boolean;
  /** ★ S5 之前遗留的插槽：直接给 work_id。与 `match` 互斥，两者都给时 `match` 优先 */
  resolveWork?: (parsed: ParsedName, entry: RawEntry) => number | null;
  /** 单文件探测超时（毫秒） */
  probeTimeoutMs?: number;
  /**
   * ★ S6-5：**有效探测档位** —— 由**服务层**用 `effectiveProbeMode(provider)` 算好后注入。
   *
   * ★★ 为什么 pipeline 自己不算（ADR-0017 §3 硬要求）：
   *   有效档位 = 自报档位 ∩ **本轮 Range 实测结果**，而实测由服务层在 `runScan()`
   *   **之前**触发（Q-ak）。pipeline 拿到 provider 时它可能还是"没测过"的状态，
   *   此时自己算 `effectiveProbeMode()` 会永远得到降级档位 —— 8MB 探测永不发生。
   *
   * ★ 不传 → 退回 `provider.probeMode()`（单测 / 本地源，与 S6-4 行为一致）。
   */
  probeMode?: ProbeMode;
  /**
   * ★ S6-4：**透传**给 `provider.list()` 的选项。
   *
   * 编排层（`service/scan_service.ts`）在这里注入短路查询与写缓存回调。
   * ★ `runScan()` **不知道**里面有什么 —— 它只是把对象传下去，核心逻辑一行未改。
   */
  listOptions?: ListOptions;
  /** A batch is not a full census. Never infer moved/missing files from its subset. */
  skipMissing?: boolean;
  onProgress?: (done: number, total: number) => void;
}

/** 单条文件的处理阶段（失败归因用） */
type Stage = 'scan' | 'probe' | 'import';

export async function runScan(opts: RunScanOptions): Promise<ScanOutcome> {
  const started = Date.now();
  const { db, provider, library } = opts;
  const probeEnabled = opts.probe !== false;
  const detectMoved = opts.detectMoved !== false && !opts.skipMissing;

  const outcome: ScanOutcome = {
    libraryId: library.id,
    scanned: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    relinked: 0,
    missing: 0,
    failures: [],
    durationMs: 0,
  };

  /* ---- 1. Scanner：枚举（★ 源离线在这里抛错，直接中止，不标 missing） ---- */
  let entries: RawEntry[];
  try {
    entries = await provider.list(library.rootPath, opts.listOptions);
  } catch (err) {
    if (err instanceof SourceUnreachableError) throw err;
    throw new SourceUnreachableError(`扫描 ${library.rootPath} 失败：${(err as Error).message}`);
  }
  outcome.scanned = entries.length;
  if (entries.length === 0) {
    // ★ 一个文件都没枚举到：可能是源挂了（也可能是真的空目录）。
    //   保守处理 —— 不标 missing，交上层判断。
    //   ★ 同样要暴露 partial：否则"扫到 0 个文件"看起来就像"这个库是空的"。
    outcome.partial = provider.lastListPartial?.() === true;
    outcome.failedDirs = outcome.partial ? (provider.failedPaths?.() ?? []) : [];
    outcome.durationMs = Date.now() - started;
    return outcome;
  }

  /* ---- 2. 现有行索引 ---- */
  const existing = listLibraryFiles(db, library.id);
  const byPath = new Map<string, MediaFileRow>();
  const byId = new Map<number, MediaFileRow>();
  for (const row of existing) {
    byPath.set(row.rel_path, row);
    byId.set(row.id, row);
  }

  /* ---- 2b. ★ S5 Matcher 准备：作品索引 + 同目录绑定表 ---- */
  const matchEnabled = opts.match === true;
  let workIndex: WorkIndex | null = null;
  const dirBindings = new Map<string, number[]>();

  if (matchEnabled) {
    workIndex = loadWorkIndex(db);
    for (const row of existing) {
      if (row.work_id === null) continue;
      const dir = dirOf(row.rel_path);
      const arr = dirBindings.get(dir);
      if (arr) {
        if (!arr.includes(row.work_id)) arr.push(row.work_id);
      } else {
        dirBindings.set(dir, [row.work_id]);
      }
    }
  }

  /**
   * ★ 移动识别的候选池 = **本次枚举没出现的既有行**（孤儿），
   *   而不是"已经标记为 missing 的行"。
   *
   * 原因：文件刚被移动的那一刻，它**还没被标记 missing** ——
   *   只有本次扫描结束才会标。若只看 missing 行，第一次移动永远认不回来，
   *   要等第二轮才生效（那时已经新建了一行、丢掉了 work_id）。
   */
  const entryPaths = new Set(entries.map((e) => e.relPath));
  const fingerprint = new Map<string, number[]>();
  if (detectMoved) {
    for (const row of existing) {
      if (entryPaths.has(row.rel_path)) continue;
      if (row.size_at_scan === null || row.mtime === null) continue;
      const key = `${row.size_at_scan}|${row.mtime}`;
      const arr = fingerprint.get(key);
      if (arr) arr.push(row.id);
      else fingerprint.set(key, [row.id]);
    }
  }

  /* ---- 3. 逐条处理（Parser → Probe → Importer） ---- */
  // ★ S6-5：优先用服务层注入的**有效档位**（自报档位 ∩ Range 实测），
  //   没注入时退回 provider.probeMode()（单测 / 本地源，行为不变）
  const probeMode = opts.probeMode ?? provider.probeMode();
  const seenIds: number[] = [];
  let done = 0;

  // 探测并发：用 Provider 自报的并发度（挂载盘会被压到 2）
  const concurrency = Math.max(1, provider.maxConcurrency());

  for (let i = 0; i < entries.length; i += concurrency) {
    const batch = entries.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map((entry) => processOne(entry, probeMode)),
    );
    for (const r of results) {
      if (r.ok) seenIds.push(r.id);
      else outcome.failures.push(r.failure);
      done += 1;
    }
    opts.onProgress?.(done, entries.length);
  }

  /* ---- 4. 缺失标记（★ 只有走到这里才说明枚举成功了） ---- */

  // ★★ partial 闸门（设计 §2.4 / ADR-0006）：
  //   只要 Provider 报告"本次枚举不完整"（有目录没枚举成功），
  //   **整轮一条 missing_since 都不写** —— 网盘抖一下 ≠ 文件丢失。
  //   ★ 走的是 Provider 自报的能力（lastListPartial），不是来源类型判断。
  //
  //   ★ Q-ai：必须把"跳过判定"这件事**暴露出去**。否则上层只能看到 missing = 0，
  //     无法区分"确实没有缺失"与"根本没判" —— 那是一种静默降级。
  const partial = provider.lastListPartial?.() === true;
  outcome.partial = partial;
  if (partial) {
    outcome.failedDirs = provider.failedPaths?.() ?? [];
    outcome.missing = 0;
  } else if (!opts.skipMissing && outcome.failures.length === 0) {
    outcome.missing = markMissingExcept(db, library.id, seenIds, now());
  }
  outcome.durationMs = Date.now() - started;
  return outcome;

  // ---------------------------------------------------------------- 单条
  async function processOne(
    entry: RawEntry,
    mode: ReturnType<StorageProvider['probeMode']>,
  ): Promise<{ ok: true; id: number } | { ok: false; failure: ScanOutcome['failures'][number] }> {
    try {
      /* Parser（纯函数） */
      const dirTitle = entry.relPath.includes('/')
        ? entry.relPath.split('/').slice(-2, -1)[0]
        : null;
      const parsed = parseFileName(entry.fileName, {
        contentKind: library.contentKind ?? null,
        dirTitle: dirTitle || null,
      });

      /* Importer：先入库拿 id（探测结果随后回填） */
      const relinkId = pickRelinkTarget(entry, byPath, fingerprint);

      let fileId: number;
      let rowBefore: MediaFileRow | null;
      if (relinkId !== null) {
        relinkMovedFile(db, relinkId, {
          relPath: entry.relPath,
          fileName: entry.fileName,
          sizeBytes: entry.sizeBytes,
          mtime: entry.mtimeSec,
        });
        fileId = relinkId;
        rowBefore = byId.get(relinkId) ?? null;
        outcome.relinked += 1;
      } else {
        const res = upsertScanFile(db, {
          source_id: entry.sourceId,
          library_id: entry.libraryId,
          rel_path: entry.relPath,
          file_name: entry.fileName,
          work_id: null,
          version_label: versionLabelFromTags(parsed),
          is_primary: false,
          size_bytes: entry.sizeBytes,
          mtime: entry.mtimeSec,
          parsed,
        });
        fileId = res.id;
        rowBefore = byPath.get(entry.relPath) ?? null;
        if (res.change === 'new') outcome.created += 1;
        else if (res.change === 'changed') outcome.updated += 1;
        else outcome.unchanged += 1;
      }

      /* ★ S5 Matcher → Importer（纯判断 → 落库，两段分开） */
      if (matchEnabled && workIndex) {
        const locked = rowBefore && rowBefore.match_locked === 1
          ? { workId: rowBefore.work_id, episodeId: rowBefore.episode_id }
          : null;
        const decision = matchCandidate(parsed, {
          index: workIndex,
          locked,
          libraryKind: library.contentKind ?? null,
          dirBindings,
          dirPath: dirOf(entry.relPath),
        });
        const applied = applyMatch(db, fileId, decision);
        recordMatch(outcome, decision);

        // ★ 新建的作品必须即时回写索引，否则同目录第二个版本会再建一部重复的片子
        if (applied.createdWork) indexAddWork(workIndex, applied.createdWork);
        // 同目录绑定表也要更新，让后续文件能走 directory 策略
        if (applied.workId !== null) {
          const dir = dirOf(entry.relPath);
          const arr = dirBindings.get(dir);
          if (arr) {
            if (!arr.includes(applied.workId)) arr.push(applied.workId);
          } else {
            dirBindings.set(dir, [applied.workId]);
          }
        }
      } else if (opts.resolveWork) {
        const wid = opts.resolveWork(parsed, entry);
        if (wid !== null) updateMediaFile(db, fileId, { work_id: wid });
      }

      /* Probe（★ 降级由 provider 的 mode 决定，调用方不得升级） */
      if (probeEnabled) {
        // ★★ S6-5（Q-ae）：`.strm` 是**文本指针**，不是视频 ——
        //   一律按 metadata_only 处理（0 字节）。读它的内容 = 解析内部 URL，
        //   那等于开始理解私有协议，与 ADR-0006 冲突。
        const fileMode: ProbeMode = isStrmEntry(entry.ext) ? 'metadata_only' : mode;

        const result = fileMode === 'header_only'
          // ★ 远程探测：自己 Range 读 ≤8MB → 临时文件 → ffprobe（绝不把 URL 交给 ffprobe）
          ? await probeRemoteHead(provider, entry, {
            mode: fileMode,
            ...(opts.probeTimeoutMs !== undefined ? { timeoutMs: opts.probeTimeoutMs } : {}),
          })
          // 本地 / 跳过：probeFile 内部对 metadata_only、filename_only 直接返回 skipped
          : await probeFile(join(entry.rootPath, entry.relPath.split('/').join('\\')), {
            mode: fileMode,
            timeoutMs: opts.probeTimeoutMs ?? 60_000,
          });

        await applyProbe(db, fileId, result, absPathOf(entry), fileMode);
      }

      return { ok: true, id: fileId };
    } catch (err) {
      return {
        ok: false,
        failure: {
          relPath: entry.relPath,
          stage: 'import' satisfies Stage,
          error: (err as Error).message,
        },
      };
    }
  }
}

/** 把探测结果落到 media_file（结构化字段见设计 §8.1） */
async function applyProbe(
  db: Db,
  fileId: number,
  result: ProbeResult,
  absPath: string,
  mode: ReturnType<StorageProvider['probeMode']>,
): Promise<void> {
  if (result.status === 'skipped') {
    markProbeSkipped(db, fileId, result.depth === 'none' ? 'none' : 'metadata');
    return;
  }
  if (result.status === 'failed') {
    // ★ 探测失败**不阻塞**：标记后继续
    markProbeFailed(db, fileId, result.error ?? 'probe failed');
    return;
  }

  const subtitles = [...result.subtitles];
  // 外挂字幕：只列目录不读内容。
  // ★★ S6-5：限定 `full` —— `header_only` 是**远程源**，absPath 是拼出来的伪路径，
  //   对它 readdir 要么报错要么读到完全无关的本地目录。远程外挂字幕不在 S6 范围。
  if (mode === 'full') {
    try {
      subtitles.push(...(await scanExternalSubtitles(absPath)));
    } catch {
      /* 字幕扫不到不影响主流程 */
    }
  }

  const defaultAudio = result.audioTracks.find((a) => a.isDefault) ?? result.audioTracks[0];

  updateMediaFile(db, fileId, {
    duration_sec: result.durationSec ?? null,
    width: result.video?.width ?? null,
    height: result.video?.height ?? null,
    video_codec: result.video?.codec ?? null,
    audio_codec: defaultAudio?.codec ?? null,
    audio_channels: defaultAudio?.channels ?? null,
    audio_layout: defaultAudio?.layout ?? null,
    hdr_type: result.video?.hdrType ?? null,
    bitrate_kbps: result.bitrateKbps ?? null,
    subtitle_tracks: JSON.stringify(subtitles),
    container: result.container ?? null,
    audio_tracks: JSON.stringify(result.audioTracks),
    probe_depth: result.depth,
    resolution_class: result.resolutionClass,
    source_tag: result.sourceTag,
    source_tag_confidence: result.sourceTagConfidence,
    probe_status: 'ok',
    probe_error: null,
  });
}

/** 本地绝对路径（★ 仅 `full` 档位有意义；远程源走 `probeRemoteHead` 的临时文件） */
function absPathOf(entry: RawEntry): string {
  return join(entry.rootPath, entry.relPath.split('/').join('\\'));
}

/** 目录部分（directory 策略用）。根目录统一记作 '.' */
function dirOf(relPath: string): string {
  const i = relPath.lastIndexOf('/');
  return i <= 0 ? '.' : relPath.slice(0, i);
}

/** 归并结果计数（S5） */
function recordMatch(outcome: ScanOutcome, d: MatchDecision): void {
  outcome.matched = (outcome.matched ?? 0) + 1;
  if (d.needsReview) outcome.needsReview = (outcome.needsReview ?? 0) + 1;
}

/**
 * 移动识别：优先按路径命中；路径没命中时，按 (size + mtime) 找**唯一**的缺失行复用。
 *
 * ★ 多个候选 → 不猜（宁可走"新建 + 标缺失"，也不能把两部片子并成一条）。
 */
function pickRelinkTarget(
  entry: RawEntry,
  byPath: Map<string, MediaFileRow>,
  fingerprint: Map<string, number[]>,
): number | null {
  if (byPath.has(entry.relPath)) return null; // 路径命中 → 正常 upsert，不需要 relink
  if (entry.mtimeSec === null) return null;
  const key = `${entry.sizeBytes}|${entry.mtimeSec}`;
  const candidates = fingerprint.get(key);
  if (!candidates || candidates.length !== 1) return null;
  const id = candidates[0]!;
  fingerprint.delete(key); // 一个缺失行只能被复用一次
  return id;
}

/** 批量落库的事务包装（供上层显式控制事务边界时用） */
export function inTransaction<T>(db: Db, fn: () => T): T {
  return tx(db, fn);
}
