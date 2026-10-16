/**
 * Repository · scan（扫描落库层 = 五层里的 Importer）
 *
 * 见 docs/SCAN_SYSTEM_DESIGN.md §6 / §7 / §8。
 *
 * 本文件是**唯一写扫描结果的地方**。职责边界：
 *   ✅ 幂等 upsert、变更判定、缺失标记、主版本提名
 *   ❌ 不做"属于哪部作品"的判断（那是 Matcher / Service）
 *   ❌ 不枚举目录（Scanner）、不解析文件名（parser.ts）、不跑 ffprobe（Probe）
 *
 * ★ media_file = 视频文件。图片资源在 asset.ts，禁止混用。
 */

import type { Db } from './db.ts';
import { b, now, tx, updateRow } from './db.ts';
import type { MediaFileRow } from './types.ts';
import { findFileBySourcePath, insertMediaFile } from './media_file.ts';
import { clearMissing } from './media_file.ts';
import type { ParsedName } from './parser.ts';

/** 变更判定结果 */
export type ScanChange = 'new' | 'changed' | 'unchanged';

export interface ScanUpsertInput {
  source_id: number;
  library_id: number;
  rel_path: string;
  file_name: string;
  work_id?: number | null;
  episode_id?: number | null;
  version_label?: string | null;
  is_primary?: boolean;
  size_bytes?: number | null;
  mtime?: number | null;
  /** Parser 结果：只取 raw_name 与 confidence 落库 */
  parsed?: ParsedName | null;
  match_confidence?: number | null;
}

export interface ScanUpsertResult {
  id: number;
  change: ScanChange;
  /** 是否跳过了 is_primary 的覆盖（用户锁过） */
  primaryKept: boolean;
}

// ------------------------------------------------------------ 变更判定

/**
 * 增量扫描的变更判定：mtime + size。
 *
 * ★ mtime 拿不到时（部分网盘）退化为**只比 size**；
 *   两者都拿不到则一律视为 changed（宁可多探测一次，也不能漏掉内容变化）。
 */
export function decideChange(
  existing: MediaFileRow | null,
  stat: { sizeBytes?: number | null; mtime?: number | null },
): ScanChange {
  if (!existing) return 'new';

  // ★ 失而复得：必须重新探测（它可能已经不是原来那个文件了）
  if (existing.missing_since !== null) {
    return 'changed';
  }

  const sizeChanged =
    stat.sizeBytes != null && existing.size_at_scan != null
      ? stat.sizeBytes !== existing.size_at_scan
      : false;
  const mtimeChanged =
    stat.mtime != null && existing.mtime != null
      ? stat.mtime !== existing.mtime
      : false;

  if (sizeChanged || mtimeChanged) return 'changed';

  // 两项都拿不到 → 无法证明没变，按 changed 处理
  if (stat.sizeBytes == null && stat.mtime == null) return 'changed';
  return 'unchanged';
}

// ------------------------------------------------------------ 幂等 upsert

/**
 * ★ 幂等落库：锚点是 0002 的 `UNIQUE(source_id, rel_path)`。
 *
 * 重复扫描同一目录：
 *   - new       → 插入
 *   - changed   → 更新（并清掉 missing_since）
 *   - unchanged → 只清 missing_since，其余字段不动（避免无谓写放大）
 *
 * ★ `primary_locked = 1` 的行**不会被自动改 is_primary**
 *   （设计 §5.2：每次扫描重算会覆盖用户手选，这是被明确禁止的）。
 */
export function upsertScanFile(db: Db, input: ScanUpsertInput): ScanUpsertResult {
  const existing = findFileBySourcePath(db, input.source_id, input.rel_path);
  const change = decideChange(existing, {
    sizeBytes: input.size_bytes ?? null,
    mtime: input.mtime ?? null,
  });

  const probePending = input.parsed
    ? { raw_name: input.parsed.rawName, parse_confidence: input.parsed.confidence }
    : {};

  if (!existing) {
    const id = insertMediaFile(db, {
      source_id: input.source_id,
      library_id: input.library_id,
      rel_path: input.rel_path,
      file_name: input.file_name,
      work_id: input.work_id ?? null,
      episode_id: input.episode_id ?? null,
      version_label: input.version_label ?? null,
      is_primary: input.is_primary ?? false,
      size_bytes: input.size_bytes ?? null,
      size_at_scan: input.size_bytes ?? null,
      mtime: input.mtime ?? null,
      match_confidence: input.match_confidence ?? null,
      ...probePending,
      probe_status: 'pending',
    });
    return { id, change, primaryKept: false };
  }

  const primaryKept = existing.primary_locked === 1;

  if (change === 'unchanged') {
    if (existing.missing_since !== null) clearMissing(db, existing.id);
    return { id: existing.id, change, primaryKept };
  }

  updateRow(
    db,
    'media_file',
    existing.id,
    {
      file_name: input.file_name,
      library_id: input.library_id,
      work_id: input.work_id ?? null,
      episode_id: input.episode_id ?? null,
      version_label: input.version_label ?? null,
      // ★ 用户锁过主版本 → 本次不覆盖
      ...(primaryKept ? {} : { is_primary: b(input.is_primary ?? false) ?? 0 }),
      size_bytes: input.size_bytes ?? null,
      size_at_scan: input.size_bytes ?? null,
      mtime: input.mtime ?? null,
      match_confidence: input.match_confidence ?? null,
      ...probePending,
      missing_since: null,
      updated_at: now(),
    },
    MEDIA_UPDATE_COLUMNS,
  );

  return { id: existing.id, change, primaryKept };
}

/** upsert 允许更新的列（白名单，防 UI 传野字段） */
const MEDIA_UPDATE_COLUMNS = [
  'file_name', 'library_id', 'work_id', 'episode_id', 'version_label', 'is_primary',
  'size_bytes', 'size_at_scan', 'mtime', 'match_confidence',
  'raw_name', 'parse_confidence', 'missing_since', 'probe_status', 'updated_at',
] as const;

// ------------------------------------------------------------ 缺失标记

/**
 * 把本次**没扫到**的文件标为缺失。
 *
 * ★★ 调用前提（设计 §2.4，最容易踩的坑）：
 *     **只有 `Scanner.list` 成功返回**才能调用本函数。
 *     数据源离线（115 / WebDAV 抖动）时必须中止 job 并执行**零标记** ——
 *     否则一次断网会把整个库标成"文件失踪"。
 *
 * @returns 被标记的行数
 */
export function markMissingExcept(
  db: Db,
  libraryId: number,
  seenFileIds: readonly number[],
  at?: number,
): number {
  const ts = at ?? now();
  if (seenFileIds.length === 0) {
    // 一个都没扫到 —— 极可能是源挂了，而不是真的一本书都没了
    return 0;
  }

  const placeholders = seenFileIds.map(() => '?').join(', ');
  const stmt = db.prepare(
    `UPDATE media_file SET missing_since = ?, updated_at = ?
      WHERE library_id = ?
        AND missing_since IS NULL
        AND id NOT IN (${placeholders})`,
  );
  const result = stmt.run(ts, ts, libraryId, ...(seenFileIds as number[]));
  return Number(result.changes);
}

/** 文件重新出现：清掉缺失标记 */
export function markFound(db: Db, id: number): boolean {
  return clearMissing(db, id);
}

/** 缺失文件索引：按 (size, mtime) 找候选，用于"文件被移动/重命名"的识别 */
export interface MissingCandidate {
  id: number;
  size: number | null;
  mtime: number | null;
}

/**
 * 复用一条"失踪"的行 —— 文件被**移动或重命名**时的处理策略。
 *
 * ★ 为什么需要它：默认行为是"旧路径标 missing + 新路径新建"，
 *   这会让整理过目录的用户丢掉 work_id 与播放进度（新行是空的）。
 *
 * ★ 判定必须**严格**：只有 (size_bytes, mtime) 都相同**且候选唯一**时才复用，
 *   多个候选一律不猜 —— 猜错会把两部不同的片子并成一条。
 *
 * @returns 是否复用了该行
 */
export function relinkMovedFile(
  db: Db,
  id: number,
  next: { relPath: string; fileName: string; sizeBytes: number | null; mtime: number | null },
): boolean {
  return updateRow(
    db,
    'media_file',
    id,
    {
      rel_path: next.relPath,
      file_name: next.fileName,
      size_bytes: next.sizeBytes,
      size_at_scan: next.sizeBytes,
      mtime: next.mtime,
      missing_since: null,
      probe_status: 'pending', // ★ 换了路径要重新探测
      updated_at: now(),
    },
    RELINK_COLUMNS,
  );
}

const RELINK_COLUMNS = [
  'rel_path', 'file_name', 'size_bytes', 'size_at_scan', 'mtime',
  'missing_since', 'probe_status', 'updated_at',
] as const;

/**
 * 取出某库里所有"当前标记为缺失"的行，供移动识别使用。
 * 只查缺失行 —— 未缺失的行有路径锚点，不需要指纹匹配。
 */
export function listMissingCandidates(db: Db, libraryId: number): MissingCandidate[] {
  return db
    .prepare(
      `SELECT id, size_at_scan AS size, mtime FROM media_file
        WHERE library_id = ? AND missing_since IS NOT NULL`,
    )
    .all(libraryId) as unknown as MissingCandidate[];
}

/** 取出某库全部行（幂等比对与缺失标记用） */
export function listLibraryFiles(db: Db, libraryId: number): MediaFileRow[] {
  return db
    .prepare('SELECT * FROM media_file WHERE library_id = ?')
    .all(libraryId) as unknown as MediaFileRow[];
}

// ------------------------------------------------------------ 主版本提名

export interface PrimaryCandidate {
  id: number;
  width?: number | null;
  height?: number | null;
  hdrType?: string | null;
  bitrateKbps?: number | null;
  /** 远程源（挂载盘 / 网盘）在同级时让位于本地 */
  remote?: boolean;
}

const HDR_RANK: Record<string, number> = {
  dv: 4, hdr10plus: 3, hdr10: 2, hlg: 1, sdr: 0,
};

/**
 * 提名默认播放版本（设计 §5.2）。**纯函数**，可单测。
 *
 * 优先级：分辨率 → HDR → 码率 → 本地优先 → id 最小（稳定，不抖动）。
 *
 * ★ 锁过的行（primary_locked=1）由调用方排除，本函数不查库。
 */
export function nominatePrimary(files: readonly PrimaryCandidate[]): number | null {
  if (files.length === 0) return null;

  /**
   * 逐字段**字典序**比较，而不是加权求和 ——
   * 加权会把"1080p 超高码率"算到"4K 低码率"前面（位段重叠），那是错的。
   */
  const key = (f: PrimaryCandidate): readonly number[] => {
    const h = f.height ?? 0;
    const w = f.width ?? 0;
    const res = h >= 2160 || w >= 3840 ? 4 : h >= 1080 || w >= 1920 ? 3 : h >= 720 ? 2 : 1;
    const px = Math.max((h || 0) * 16, (w || 0) * 9); // 超宽片（3840x1600）也按高度档位算
    const hdr = HDR_RANK[(f.hdrType ?? 'sdr').toLowerCase()] ?? 0;
    const bit = f.bitrateKbps ?? 0;
    const local = f.remote ? 0 : 1;
    return [hdr, res, px, bit, local];
  };

  return files
    .slice()
    .sort((a, b2) => {
      const ka = key(a);
      const kb = key(b2);
      for (let i = 0; i < ka.length; i += 1) {
        if (kb[i]! !== ka[i]!) return kb[i]! - ka[i]!; // 降序：越大越优先
      }
      return a.id - b2.id; // 完全相同 → id 小的胜出（稳定，不抖动）
    })[0]!.id;
}

// ------------------------------------------------------------ 批量（事务）

/**
 * 一批候选落库。**一个 library 一次扫描 = 调用一次**，每批一个事务。
 *
 * ★ 单条失败**不回滚整批**：记录后继续（一颗老鼠屎不能毁掉一次 5000 文件的扫描）。
 *   失败的候选原样返回，交给上层记 job_log。
 */
export function importBatch(
  db: Db,
  inputs: readonly ScanUpsertInput[],
): { results: ScanUpsertResult[]; failures: { input: ScanUpsertInput; error: string }[] } {
  const results: ScanUpsertResult[] = [];
  const failures: { input: ScanUpsertInput; error: string }[] = [];

  tx(db, () => {
    for (const input of inputs) {
      try {
        results.push(upsertScanFile(db, input));
      } catch (err) {
        failures.push({ input, error: (err as Error).message });
      }
    }
  });

  return { results, failures };
}
