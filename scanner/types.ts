/**
 * Scanner / Probe 层 · 类型
 *
 * ★ 分层铁律（2026-09-26 用户确认）：
 *   Scanner 只负责**枚举 + 变更检测**
 *   Probe   只负责**媒体技术信息获取**
 *   ❌ 不允许混入 Matcher（作品归并）、TMDB（刮削）、UI 逻辑
 *
 * 见 docs/SCAN_SYSTEM_DESIGN.md §2（Scanner）/ §4（Probe）
 */

/** 数据源类型（与 `source.kind` 的 CHECK 一致） */
export type SourceKind = 'local' | 'webdav' | 'openlist' | 'smb';

/**
 * 探测深度（★ 由 Provider 自报，不是调用方决定）
 *
 * 设计 §4.1：远程源跑完整 ffprobe = 把整个文件下载一遍。
 * 所以**每个 Provider 必须声明自己的探测能力**，调用方不得擅自升级。
 */
export type ProbeMode =
  | 'full'          // 本地盘：读完整文件
  | 'header_only'   // WebDAV / 网盘 API：只读前几 MB
  | 'metadata_only' // 挂载盘：不跑 ffprobe，技术字段靠文件名兜底
  | 'filename_only';// 用户显式关闭探测

/** 单条文件统计信息 */
export interface FileStat {
  sizeBytes: number;
  /** UTC Unix 秒。部分网盘拿不到 → null */
  mtimeSec: number | null;
}

/**
 * Scanner 的唯一产物。
 *
 * ★ 它**只描述"磁盘上有什么"**，不含任何作品语义 ——
 *   标题/年份/季集是 Parser 的事，属于哪部作品是 Matcher 的事。
 */
export interface RawEntry {
  sourceId: number;
  libraryId: number;
  /** 库根路径（绝对） */
  rootPath: string;
  /** 相对库根的路径，统一用 `/` 分隔（幂等锚点的一半） */
  relPath: string;
  fileName: string;
  ext: string;
  sizeBytes: number;
  mtimeSec: number | null;
  depth: number;
  /** 可疑标记：样片 / 花絮 / 超大文件 —— 只标记，不丢弃 */
  suspects: ('sample' | 'trailer' | 'oversize')[];
}

/** HDR 类型（0002 扩展后的枚举；`hdr_type` 无 CHECK，属应用层约定） */
export type HdrType = 'sdr' | 'hdr10' | 'hdr10plus' | 'dv' | 'hlg';

/** 探测结果（纯数据，落库前由 Importer 消费） */
export interface ProbeResult {
  status: 'ok' | 'failed' | 'skipped';
  depth: 'full' | 'header' | 'metadata' | 'none';
  error?: string;
  container?: string;
  durationSec?: number;
  bitrateKbps?: number;
  video?: {
    codec?: string;
    width?: number;
    height?: number;
    bitDepth?: number;
    hdrType: HdrType;
    hdrConfidence: number;
  };
  audioTracks: AudioTrack[];
  subtitles: SubtitleInfo[];
  resolutionClass: '4k' | '1080p' | '720p' | 'sd' | 'other';
  sourceTag: 'remux' | 'bluray' | 'webdl' | 'webrip' | 'hdtv' | 'dvd' | 'unknown';
  sourceTagConfidence: number;
}

export interface AudioTrack {
  index: number;
  codec?: string;
  channels?: number;
  layout?: string;
  lang?: string;
  title?: string;
  isDefault: boolean;
}

/** 内嵌字幕轨 + 外挂字幕 */
export interface SubtitleInfo {
  index?: number;
  codec?: string;
  lang?: string;
  title?: string;
  isDefault?: boolean;
  isForced?: boolean;
  external: boolean;
  /** 外挂字幕的相对路径 */
  relPath?: string;
  format?: 'srt' | 'ass' | 'ssa' | 'vtt' | 'sup' | 'idx' | 'pgs';
}

/** 扫描任务结果 */
export interface ScanOutcome {
  libraryId: number;
  /** 本次枚举到的文件数 */
  scanned: number;
  created: number;
  updated: number;
  unchanged: number;
  /** 移动/重命名后被**复用**（不是新建）的行数 */
  relinked: number;
  /** 新标记缺失的行数 */
  missing: number;
  /**
   * ★ S6-3（Q-ai）：本轮枚举**不完整**（有目录没枚举成功）。
   *
   * 为真时 `missing` 恒为 0 —— 不是"确实没有缺失"，而是**跳过了缺失判定**。
   * ★ 这个字段必须存在，否则 UI 会显示"扫描完成，0 缺失"，
   *   用户以为一切正常，实际上有目录根本没扫到（**静默降级**）。
   */
  partial?: boolean;
  /** ★ S6-3（Q-ai）：没枚举成功的目录（相对库根）。供日志与 UI 提示 */
  failedDirs?: readonly string[];
  /** ★ S5：完成归并的文件数（含新建作品） */
  matched?: number;
  /** ★ S5：进待确认队列的文件数（fuzzy / conflict / unknown） */
  needsReview?: number;
  /** 单条失败（不中断整批），见设计 §6.4 */
  failures: { relPath: string; stage: 'scan' | 'probe' | 'import'; error: string }[];
  durationMs: number;
}

/** 源不可达：整个库中止，**绝不**标 missing（设计 §2.4） */
export class SourceUnreachableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceUnreachableError';
  }
}

/** 能力未实现（WebDAV / OpenList 留待后续阶段） */
export class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotImplementedError';
  }
}
