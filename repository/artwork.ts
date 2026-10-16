/**
 * Repository · artwork（图片变体）
 *
 * ★ 只处理【图片资源 asset 的尺寸变体】。视频文件在 media_file.ts，禁止混用。
 *
 * 依据：docs/DB_SCHEMA_REFERENCE.md §2、docs/adr/ADR-0001
 *
 * 关键点：
 *  - status 默认 **virtual** —— 变体未落盘但可推导（transform 可重放）。
 *    6 个槽位全物化会让磁盘 ×6，所以默认不落盘。
 *  - 淘汰只删变体，**源图 asset 不动** —— 源图删了变体再也生成不出来。
 *  - tier 取值沿用 P8 冻结的槽位阶梯名：poster|thumb|heroFar|heroNear|chan|still
 */

import type { Db } from './db.ts';
import { now } from './db.ts';
import type { ArtworkRow } from './types.ts';

export interface ArtworkInput {
  asset_id: number;
  tier: string;
  slot?: string | null;
  width: number;
  height: number;
  status?: ArtworkRow['status'];
  transform?: string | null;
}

/**
 * 登记 / 更新一个变体。唯一键 (asset_id, tier, width, height)。
 * @returns artwork.id
 */
export function upsertArtwork(db: Db, input: ArtworkInput): number {
  const ts = now();
  db.prepare(
    `INSERT INTO artwork (asset_id, tier, slot, width, height, status, transform, created_at, updated_at)
     VALUES (@asset_id, @tier, @slot, @width, @height, @status, @transform, @ts, @ts)
     ON CONFLICT(asset_id, tier, width, height) DO UPDATE SET
       slot        = excluded.slot,
       status      = excluded.status,
       transform   = excluded.transform,
       updated_at  = excluded.updated_at`,
  ).run({
    asset_id: input.asset_id,
    tier: input.tier,
    slot: input.slot ?? null,
    width: input.width,
    height: input.height,
    status: input.status ?? 'virtual',
    transform: input.transform ?? null,
    ts,
  });

  const row = db
    .prepare(
      'SELECT id FROM artwork WHERE asset_id = ? AND tier = ? AND width = ? AND height = ?',
    )
    .get(input.asset_id, input.tier, input.width, input.height) as unknown as { id: number };
  return row.id;
}

/** 命中查找：这个源图在这个尺寸下有没有现成变体 */
export function getArtwork(
  db: Db,
  assetId: number,
  tier: string,
  width: number,
  height: number,
): ArtworkRow | null {
  return (
    (db
      .prepare(
        'SELECT * FROM artwork WHERE asset_id = ? AND tier = ? AND width = ? AND height = ?',
      )
      .get(assetId, tier, width, height) as unknown as ArtworkRow) ?? null
  );
}

/** 变体落盘完成 */
export function markArtworkReady(
  db: Db,
  id: number,
  localPath: string,
  fileSize: number | null = null,
): boolean {
  return (
    db
      .prepare(
        "UPDATE artwork SET status = 'ready', local_path = ?, file_size = ?, updated_at = ? WHERE id = ?",
      )
      .run(localPath, fileSize, now(), id).changes > 0
  );
}

/** LRU 用：命中即刷新访问时间 */
export function touchArtwork(db: Db, id: number): boolean {
  return (
    db.prepare('UPDATE artwork SET last_access = ? WHERE id = ?').run(now(), id).changes > 0
  );
}

/** ★ 只删变体，源图 asset 不动 */
export function deleteArtwork(db: Db, id: number): boolean {
  return db.prepare('DELETE FROM artwork WHERE id = ?').run(id).changes > 0;
}

export function listArtworks(db: Db, assetId: number): ArtworkRow[] {
  return db
    .prepare('SELECT * FROM artwork WHERE asset_id = ? ORDER BY tier, width')
    .all(assetId) as unknown as ArtworkRow[];
}

/** 某槽位下已物化的变体（缓存预热 / 淘汰用） */
export function listReadyArtworks(db: Db, slot: string): ArtworkRow[] {
  return db
    .prepare("SELECT * FROM artwork WHERE slot = ? AND status = 'ready' ORDER BY last_access")
    .all(slot) as unknown as ArtworkRow[];
}
