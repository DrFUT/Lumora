/**
 * Repository · media_file（★ 视频文件）
 *
 * ★★ 本文件处理的是【视频文件】，不是图片资源。
 *    图片资源在 asset.ts（海报 / 背景图 / 剧照 / 头像 / 封面）。
 *    禁止把视频路径写进 asset，也禁止把海报路径写进 media_file。
 *
 * 一部作品可有多个文件（4K / 1080p / 导演剪辑版），一个文件只属于一个作品。
 */

import type { Db } from './db.ts';
import { b, insertRow, now, tx, updateRow } from './db.ts';
import type { MediaFileRow } from './types.ts';

export interface MediaFileInput {
  source_id?: number | null;
  library_id?: number | null;
  rel_path: string;
  file_name: string;
  work_id?: number | null;
  episode_id?: number | null;
  version_label?: string | null;
  is_primary?: boolean;
  size_bytes?: number | null;
  duration_sec?: number | null;
  width?: number | null;
  height?: number | null;
  video_codec?: string | null;
  audio_codec?: string | null;
  hdr_type?: string | null;
  audio_channels?: number | null;
  audio_layout?: string | null;
  bitrate_kbps?: number | null;
  subtitle_tracks?: string | null;
  container?: string | null;
  probe_status?: MediaFileRow['probe_status'];
  probe_error?: string | null;
  file_hash?: string | null;
  mtime?: number | null;
  size_at_scan?: number | null;

  /* ---- 0002_scan.sql 新增：扫描与探测的结构化字段 ----
     见 docs/SCAN_SYSTEM_DESIGN.md §8.3 */

  /** 原始文件名。★ 永远原样保留，解析失败时用户要靠它辨认 */
  raw_name?: string | null;
  /** 解析置信度 0–1。< 0.5 → 待确认队列 */
  parse_confidence?: number | null;
  /** 归并匹配置信度 0–1。歧义时 0 */
  match_confidence?: number | null;
  /** ★ 多音轨 JSON：0001 的单值音轨装不下第二条 */
  audio_tracks?: string | null;
  /** full | header | metadata | none —— 由数据源类型决定 */
  probe_depth?: 'full' | 'header' | 'metadata' | 'none' | null;
  /** 4k | 1080p | 720p | sd | other —— 由 width/height 推导后落库 */
  resolution_class?: '4k' | '1080p' | '720p' | 'sd' | 'other' | null;
  /** remux | bluray | webdl | webrip | hdtv | dvd | unknown */
  source_tag?: 'remux' | 'bluray' | 'webdl' | 'webrip' | 'hdtv' | 'dvd' | 'unknown' | null;
  /** remux 靠文件名+码率猜，低置信时 UI 不强显示 */
  source_tag_confidence?: number | null;
  /** ★ 用户手选过主版本 → 扫描不再自动改 is_primary */
  primary_locked?: boolean;

  /* ---- 0004_webdav.sql 新增：网盘 size 可信度 ---- */

  /** ★ 1 = size 可疑（getcontentlength 不准）→ 不得提名 is_primary、不得据此判变更 */
  size_untrusted?: boolean;
}

const MEDIA_COLUMNS = [
  'source_id', 'library_id', 'rel_path', 'file_name', 'work_id', 'episode_id',
  'version_label', 'is_primary', 'size_bytes', 'duration_sec', 'width', 'height',
  'video_codec', 'audio_codec', 'hdr_type', 'audio_channels', 'audio_layout',
  'bitrate_kbps', 'subtitle_tracks', 'container', 'probe_status', 'probe_error',
  'file_hash', 'mtime', 'size_at_scan', 'missing_since',
  // 0002_scan.sql
  'raw_name', 'parse_confidence', 'match_confidence', 'audio_tracks',
  'probe_depth', 'resolution_class', 'source_tag', 'source_tag_confidence',
  'primary_locked',
  // 0004_webdav.sql（S6：网盘 size 不可信标记）
  // ★ 0003 的 match_state / match_locked / match_note **故意不在**这里 ——
  //   它们只能经 repository/match.ts 的 MATCH_COLUMNS 写，避免绕过人工锁
  'size_untrusted',
] as const;

export function insertMediaFile(db: Db, input: MediaFileInput): number {
  const ts = now();
  return insertRow(db, 'media_file', {
    ...input,
    is_primary: b(input.is_primary ?? false) ?? 0,
    probe_status: input.probe_status ?? 'pending',
    added_at: ts,
    updated_at: ts,
  });
}

export function getMediaFile(db: Db, id: number): MediaFileRow | null {
  return (db.prepare('SELECT * FROM media_file WHERE id = ?').get(id) as unknown as MediaFileRow) ?? null;
}

export function updateMediaFile(db: Db, id: number, patch: Partial<MediaFileInput>): boolean {
  return updateRow(db, 'media_file', id, { ...patch, updated_at: now() }, MEDIA_COLUMNS);
}

export function deleteMediaFile(db: Db, id: number): boolean {
  return db.prepare('DELETE FROM media_file WHERE id = ?').run(id).changes > 0;
}

/** 一部作品的全部版本（主版本在前） */
export function listFilesByWork(db: Db, workId: number): MediaFileRow[] {
  return db
    .prepare(
      'SELECT * FROM media_file WHERE work_id = ? ORDER BY is_primary DESC, id',
    )
    .all(workId) as unknown as MediaFileRow[];
}

/** 默认播放项（多版本时首选） */
export function getPrimaryFile(db: Db, workId: number): MediaFileRow | null {
  const rows = listFilesByWork(db, workId);
  return rows.length > 0 ? (rows[0] as unknown as MediaFileRow) : null;
}

/** An explicit episode must never silently resolve to another file. */
export function getPlaybackFile(db: Db, workId: number, episodeId?: number | null): MediaFileRow | null {
  if (episodeId == null) return getPrimaryFile(db, workId);
  if (!Number.isSafeInteger(episodeId) || episodeId <= 0) return null;
  return (db.prepare(`SELECT f.* FROM media_file f JOIN episode e ON e.id=f.episode_id
    WHERE f.work_id=? AND e.work_id=? AND e.id=? AND f.missing_since IS NULL
    ORDER BY f.is_primary DESC,f.id LIMIT 1`).get(workId,workId,episodeId) as unknown as MediaFileRow) ?? null;
}

export function listFilesByLibrary(db: Db, libraryId: number): MediaFileRow[] {
  return db
    .prepare('SELECT * FROM media_file WHERE library_id = ? ORDER BY rel_path')
    .all(libraryId) as unknown as MediaFileRow[];
}

export function listFilesByEpisode(db: Db, episodeId: number): MediaFileRow[] {
  return db
    .prepare('SELECT * FROM media_file WHERE episode_id = ? ORDER BY id')
    .all(episodeId) as unknown as MediaFileRow[];
}

/** 增量扫描：按 (library, rel_path) 找已存在的文件 */
export function findFileByPath(
  db: Db,
  libraryId: number,
  relPath: string,
): MediaFileRow | null {
  return (
    (db
      .prepare('SELECT * FROM media_file WHERE library_id = ? AND rel_path = ?')
      .get(libraryId, relPath) as unknown as MediaFileRow) ?? null
  );
}

/**
 * ★ 增量扫描的**幂等锚点**：按 (source, rel_path) 找已存在的文件。
 *   对应 0002_scan.sql 的 `UNIQUE(source_id, rel_path)`（设计 §6.1 / G1）。
 *
 *   为什么用 source_id 而不是 library_id：同一数据源下 rel_path 唯一，
 *   而 library 可能嵌套配置（一个库指向另一个库的子目录）。
 */
export function findFileBySourcePath(
  db: Db,
  sourceId: number,
  relPath: string,
): MediaFileRow | null {
  return (
    (db
      .prepare('SELECT * FROM media_file WHERE source_id = ? AND rel_path = ?')
      .get(sourceId, relPath) as unknown as MediaFileRow) ?? null
  );
}

/**
 * 切换默认播放版本：同一作品下只能有一个 is_primary。
 *
 * ★ 同时置 `primary_locked = 1` —— 用户手选过之后，**扫描不得再自动改**
 *   （设计 §5.2：每次扫描重算会覆盖用户手选，这是被明确禁止的）。
 */
export function setPrimaryFile(db: Db, workId: number, mediaFileId: number): void {
  tx(db, () => {
    db.prepare(
      'UPDATE media_file SET is_primary = 0, primary_locked = 0 WHERE work_id = ?',
    ).run(workId);
    db.prepare(
      'UPDATE media_file SET is_primary = 1, primary_locked = 1 WHERE id = ?',
    ).run(mediaFileId);
  });
}

/** L0 快扫发现文件消失 */
export function markMissing(db: Db, id: number, at?: number): boolean {
  return updateRow(db, 'media_file', id, {
    missing_since: at ?? now(),
    updated_at: now(),
  }, MEDIA_COLUMNS);
}

/** 文件回来了 */
export function clearMissing(db: Db, id: number): boolean {
  return updateRow(db, 'media_file', id, {
    missing_since: null,
    updated_at: now(),
  }, MEDIA_COLUMNS);
}

export function listMissingFiles(db: Db): MediaFileRow[] {
  return db
    .prepare('SELECT * FROM media_file WHERE missing_since IS NOT NULL ORDER BY missing_since')
    .all() as unknown as MediaFileRow[];
}

/**
 * ffprobe 结果落库。
 *
 * ★ 结构化字段（0002）：`audio_tracks` 存**全部音轨** JSON，
 *   单值 `audio_codec` / `audio_channels` / `audio_layout` 只存**默认轨**的冗余值。
 *   `resolution_class` / `source_tag` 由调用方（Probe 层）算好后传入。
 */
export function applyProbeResult(
  db: Db,
  id: number,
  result: {
    duration_sec?: number | null;
    width?: number | null;
    height?: number | null;
    video_codec?: string | null;
    audio_codec?: string | null;
    hdr_type?: string | null;
    audio_channels?: number | null;
    audio_layout?: string | null;
    bitrate_kbps?: number | null;
    subtitle_tracks?: string | null;
    container?: string | null;
    /* 0002 */
    audio_tracks?: string | null;
    probe_depth?: MediaFileInput['probe_depth'];
    resolution_class?: MediaFileInput['resolution_class'];
    source_tag?: MediaFileInput['source_tag'];
    source_tag_confidence?: number | null;
  },
): boolean {
  return updateRow(db, 'media_file', id, {
    ...result,
    probe_status: 'ok',
    probe_error: null,
    updated_at: now(),
  }, MEDIA_COLUMNS);
}

/** 探测被跳过（挂载盘 / 用户关闭）或失败 */
export function markProbeFailed(db: Db, id: number, error: string): boolean {
  return updateRow(db, 'media_file', id, {
    probe_status: 'failed',
    probe_error: error,
    updated_at: now(),
  }, MEDIA_COLUMNS);
}

/**
 * 探测跳过：115 挂载盘 / 远程映射盘的默认行为。
 *
 * ★ 跑完整 ffprobe 等于把整个文件下载一遍（设计 §4.1），
 *   这类文件必须走这里，技术字段留空、靠文件名标签兜底。
 */
export function markProbeSkipped(
  db: Db,
  id: number,
  depth: 'metadata' | 'none' = 'metadata',
): boolean {
  return updateRow(db, 'media_file', id, {
    probe_status: 'skipped',
    probe_depth: depth,
    updated_at: now(),
  }, MEDIA_COLUMNS);
}

/** 待确认队列：解析或归并置信度过低的文件（设计 §3.4 / §5.1） */
export function listFilesNeedingReview(db: Db, threshold = 0.5): MediaFileRow[] {
  return db
    .prepare(
      `SELECT * FROM media_file
        WHERE (parse_confidence IS NOT NULL AND parse_confidence < ?)
           OR (match_confidence IS NOT NULL AND match_confidence < ?)
        ORDER BY parse_confidence, rel_path`,
    )
    .all(threshold, threshold) as unknown as MediaFileRow[];
}
