/**
 * Repository · asset / artwork / work_asset
 *
 * ★ 本文件只处理【图片资源】。视频文件在 media_file.ts，禁止混用。
 *   图片 = 海报 / 背景图 / 剧照 / 头像 / 封面；视频 = mkv / mp4。
 *
 * 依据：docs/DB_SCHEMA_REFERENCE.md §一、docs/adr/ADR-0001
 */

import type { Db } from './db.ts';
import { b, insertRow, now, tx, updateRow } from './db.ts';
import type { AssetRow, WorkAssetRow } from './types.ts';

// ============================================================ asset（图片源图）

export interface AssetInput {
  kind: AssetRow['kind'];
  origin: AssetRow['origin'];
  remote_url?: string | null;
  local_path?: string | null;
  source_hash?: string | null;
  content_hash?: string | null;
  width?: number | null;
  height?: number | null;
  ratio?: number | null;
  dominant_color?: string | null;
  palette?: string | null;
  blurhash?: string | null;
  file_size?: number | null;
  status?: AssetRow['status'];
}

const ASSET_COLUMNS = [
  'kind', 'origin', 'remote_url', 'local_path', 'source_hash', 'content_hash',
  'width', 'height', 'ratio', 'dominant_color', 'palette', 'blurhash',
  'file_size', 'status', 'cached_at', 'last_access', 'ref_count',
] as const;

export function insertAsset(db: Db, input: AssetInput): number {
  const ts = now();
  return insertRow(db, 'asset', {
    ...input,
    status: input.status ?? 'pending',
    created_at: ts,
    updated_at: ts,
  });
}

export function getAsset(db: Db, id: number): AssetRow | null {
  return (db.prepare('SELECT * FROM asset WHERE id = ?').get(id) as unknown as AssetRow) ?? null;
}

/**
 * ★ 去重查找：同一张图只下一次、只存一份。
 * 对应唯一索引 UNIQUE(origin, source_hash)。
 */
export function findAssetBySource(
  db: Db,
  origin: AssetRow['origin'],
  sourceHash: string,
): AssetRow | null {
  return (
    (db
      .prepare('SELECT * FROM asset WHERE origin = ? AND source_hash = ?')
      .get(origin, sourceHash) as unknown as AssetRow) ?? null
  );
}

export function updateAsset(
  db: Db,
  id: number,
  patch: Partial<AssetInput> & { cached_at?: number | null; last_access?: number | null },
): boolean {
  const ok = updateRow(db, 'asset', id, { ...patch, updated_at: now() }, ASSET_COLUMNS);
  return ok;
}

export function deleteAsset(db: Db, id: number): boolean {
  return db.prepare('DELETE FROM asset WHERE id = ?').run(id).changes > 0;
}

/**
 * ref_count 增减。
 * ★ 由 Repository/Service 统一维护，不用触发器 —— 引用方 6 张表 × 多列，
 *   触发器无法通用覆盖（见 DB_SCHEMA_REFERENCE §6.2）。
 */
export function changeRefCount(db: Db, id: number, delta: number): boolean {
  return (
    db
      .prepare('UPDATE asset SET ref_count = MAX(0, ref_count + ?) WHERE id = ?')
      .run(delta, id).changes > 0
  );
}

/** 可回收的图（引用归零） */
export function listReclaimable(db: Db): AssetRow[] {
  return db
    .prepare('SELECT * FROM asset WHERE ref_count = 0 ORDER BY last_access')
    .all() as unknown as AssetRow[];
}

// =================================================== work_asset（作品↔图片）

const ROLE_COLUMN: Record<WorkAssetRow['role'], string> = {
  poster: 'poster_asset_id',
  backdrop: 'backdrop_asset_id',
  logo: 'logo_asset_id',
  still: 'still_asset_id',
};

export interface LinkWorkAssetInput {
  work_id: number;
  asset_id: number;
  role: WorkAssetRow['role'];
  is_primary?: boolean;
  sort_order?: number;
  origin?: string | null;
  note?: string | null;
}

/** 登记一张图到作品（同角色可有多张，ADR-0001 的核心） */
export function linkWorkAsset(db: Db, input: LinkWorkAssetInput): void {
  db.prepare(
    `INSERT INTO work_asset (work_id, asset_id, role, is_primary, sort_order, origin, note, created_at)
     VALUES (@work_id, @asset_id, @role, @is_primary, @sort_order, @origin, @note, @created_at)
     ON CONFLICT(work_id, asset_id) DO UPDATE SET
       role = excluded.role,
       is_primary = excluded.is_primary,
       sort_order = excluded.sort_order`,
  ).run({
    work_id: input.work_id,
    asset_id: input.asset_id,
    role: input.role,
    is_primary: b(input.is_primary ?? false) ?? 0,
    sort_order: input.sort_order ?? 0,
    origin: input.origin ?? null,
    note: input.note ?? null,
    created_at: now(),
  });
}

/**
 * ★ 切换主图 —— 必须同步两处：
 *   ① work_asset.is_primary  ② work.<role>_asset_id（读取路径零 join 的冗余列）
 * 复杂度放在写路径（低频），读取路径（每次渲染，高频）保持零 join。
 */
export function setPrimaryWorkAsset(
  db: Db,
  workId: number,
  assetId: number,
  role: WorkAssetRow['role'],
): void {
  tx(db, () => {
    db.prepare(
      `UPDATE work_asset
         SET is_primary = CASE WHEN asset_id = @asset_id THEN 1 ELSE 0 END
       WHERE work_id = @work_id AND role = @role`,
    ).run({ work_id: workId, asset_id: assetId, role });

    const column = ROLE_COLUMN[role];
    db.prepare(`UPDATE work SET ${column} = ? WHERE id = ?`).run(assetId, workId);
  });
}

/** 作品在某角色下的全部图（主图在前） */
export function listWorkAssets(
  db: Db,
  workId: number,
  role?: WorkAssetRow['role'],
): WorkAssetRow[] {
  if (role) {
    return db
      .prepare(
        'SELECT * FROM work_asset WHERE work_id = ? AND role = ? ORDER BY is_primary DESC, sort_order',
      )
      .all(workId, role) as unknown as WorkAssetRow[];
  }
  return db
    .prepare(
      'SELECT * FROM work_asset WHERE work_id = ? ORDER BY role, is_primary DESC, sort_order',
    )
    .all(workId) as unknown as WorkAssetRow[];
}

export function unlinkWorkAsset(db: Db, workId: number, assetId: number): boolean {
  return (
    db
      .prepare('DELETE FROM work_asset WHERE work_id = ? AND asset_id = ?')
      .run(workId, assetId).changes > 0
  );
}
