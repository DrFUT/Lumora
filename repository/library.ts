/**
 * Repository · library / source（媒体库与数据源）
 *
 * source（local / webdav / openlist / smb）→ library（目录）→ media_file（视频文件）
 *
 * ★ 敏感凭据不入库：密码走 Windows 凭据管理器，这里只存 secret_ref（键名）。
 * ★ 本文件处理的是【扫描入口】，视频文件本身在 media_file.ts，图片在 asset.ts。
 */

import type { Db } from './db.ts';
import { b, insertRow, now, updateRow } from './db.ts';
import type { LibraryRow, SourceRow } from './types.ts';

// ------------------------------------------------------------------- source

export interface SourceInput {
  kind: SourceRow['kind'];
  name: string;
  config?: string | null;
  secret_ref?: string | null;
  enabled?: boolean;
  /** ★ 0004：L0 身份指纹（Service 层算好后写入；变更 → 清该源全部 dir_cache） */
  fingerprint?: string | null;
  /** ★ 0004 / Q-aa：目录 etag 短路开关，**默认 0**。转 0/1 由调用方保证 */
  trust_dir_etag?: number;
}

const SOURCE_COLUMNS = [
  'kind', 'name', 'config', 'secret_ref', 'enabled', 'last_online_at', 'last_error',
  // 0004_webdav.sql（S6 缓存层）
  'fingerprint', 'trust_dir_etag',
  // 0005_webdav_range.sql（S6-3 Q-aj：Range 能力，**仅展示**）
  'range_capability', 'range_checked_at',
] as const;

export function insertSource(db: Db, input: SourceInput): number {
  const ts = now();
  return insertRow(db, 'source', {
    ...input,
    enabled: b(input.enabled ?? true) ?? 1,
    created_at: ts,
    updated_at: ts,
  });
}

export function getSource(db: Db, id: number): SourceRow | null {
  return (db.prepare('SELECT * FROM source WHERE id = ?').get(id) as unknown as SourceRow) ?? null;
}

export function updateSource(db: Db, id: number, patch: Partial<SourceInput>): boolean {
  return updateRow(db, 'source', id, { ...patch, updated_at: now() }, SOURCE_COLUMNS);
}

/** 连通性状态由 ScanService 回写 */
export function setSourceStatus(
  db: Db,
  id: number,
  ok: boolean,
  error: string | null = null,
): boolean {
  return updateRow(db, 'source', id, {
    last_online_at: ok ? now() : null,
    last_error: error,
    updated_at: now(),
  }, SOURCE_COLUMNS);
}

export function deleteSource(db: Db, id: number): boolean {
  return db.prepare('DELETE FROM source WHERE id = ?').run(id).changes > 0;
}

export function listSources(db: Db): SourceRow[] {
  return db.prepare('SELECT * FROM source ORDER BY id').all() as unknown as SourceRow[];
}

export function listEnabledSources(db: Db): SourceRow[] {
  return db
    .prepare('SELECT * FROM source WHERE enabled = 1 ORDER BY id')
    .all() as unknown as SourceRow[];
}

// ------------------------------------------------------------------ library

export interface LibraryInput {
  source_id: number;
  name: string;
  root_path: string;
  content_kind?: LibraryRow['content_kind'];
  scrape_profile?: string | null;
  scan_interval_min?: number;
  enabled?: boolean;
  sort_order?: number;
}

const LIBRARY_COLUMNS = [
  'source_id', 'name', 'root_path', 'content_kind', 'scrape_profile',
  'scan_interval_min', 'enabled', 'sort_order',
] as const;

export function insertLibrary(db: Db, input: LibraryInput): number {
  const ts = now();
  return insertRow(db, 'library', {
    ...input,
    content_kind: input.content_kind ?? 'mixed',
    scan_interval_min: input.scan_interval_min ?? 0,
    enabled: b(input.enabled ?? true) ?? 1,
    sort_order: input.sort_order ?? 0,
    created_at: ts,
    updated_at: ts,
  });
}

export function getLibrary(db: Db, id: number): LibraryRow | null {
  return (db.prepare('SELECT * FROM library WHERE id = ?').get(id) as unknown as LibraryRow) ?? null;
}

export function updateLibrary(db: Db, id: number, patch: Partial<LibraryInput>): boolean {
  return updateRow(db, 'library', id, { ...patch, updated_at: now() }, LIBRARY_COLUMNS);
}

export function deleteLibrary(db: Db, id: number): boolean {
  return db.prepare('DELETE FROM library WHERE id = ?').run(id).changes > 0;
}

export function listLibraries(db: Db, sourceId?: number): LibraryRow[] {
  if (sourceId !== undefined) {
    return db
      .prepare('SELECT * FROM library WHERE source_id = ? ORDER BY sort_order, id')
      .all(sourceId) as unknown as LibraryRow[];
  }
  return db
    .prepare('SELECT * FROM library ORDER BY source_id, sort_order, id')
    .all() as unknown as LibraryRow[];
}

export function listEnabledLibraries(db: Db): LibraryRow[] {
  return db
    .prepare('SELECT * FROM library WHERE enabled = 1 ORDER BY source_id, sort_order, id')
    .all() as unknown as LibraryRow[];
}

/** 到点该扫的库（scan_interval_min > 0） */
export function listScannableLibraries(db: Db): LibraryRow[] {
  return db
    .prepare(
      'SELECT * FROM library WHERE enabled = 1 AND scan_interval_min > 0 ORDER BY id',
    )
    .all() as unknown as LibraryRow[];
}
