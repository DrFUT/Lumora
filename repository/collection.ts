/**
 * Repository · collection（内容组织单元）
 *
 * 依据：docs/adr/ADR-0002（album 已退役，合并于此）
 *  ★ type（它是什么）与 source（它怎么来的）是两个维度，禁止混合：
 *    用户手工导演专题 = director + manual；AI 推荐 = ai + ai。
 *
 * 物化策略（由 Service 决定，Repository 只提供能力）：
 *  | source  | 落 collection_item | 理由                       |
 *  |---------|--------------------|----------------------------|
 *  | manual  | ✅                 | 用户显式指定，顺序有语义   |
 *  | rule    | ❌                 | 活的查询，实时解 SQL       |
 *  | ai      | ✅                 | 一次性产出，不固化会乱跳   |
 *  | tmdb    | ✅                 | 系列成员由外部确定         |
 */

import type { Db } from './db.ts';
import { b, insertRow, now, tx, updateRow } from './db.ts';
import type { CollectionItemRow, CollectionRow } from './types.ts';

export interface CollectionInput {
  name: string;
  subtitle?: string | null;
  type?: CollectionRow['type'];
  source?: CollectionRow['source'];
  filter?: string | null;
  sort?: string | null;
  layout?: CollectionRow['layout'];
  cover_mode?: CollectionRow['cover_mode'];
  cover_asset_id?: number | null;
  poster_asset_id?: number | null;
  backdrop_asset_id?: number | null;
  channel_id?: string | null;
  /** ★ 0007 新增：挂在哪个栏目下。传 null = 移入未归类区 */
  section_id?: number | null;
  sort_order?: number;
  visible?: boolean;
  owner?: CollectionRow['owner'];
  pinned?: boolean;
  tmdb_id?: number | null;
}

const COLLECTION_COLUMNS = [
  'name', 'subtitle', 'type', 'source', 'filter', 'sort', 'layout',
  'cover_mode', 'cover_asset_id', 'poster_asset_id', 'backdrop_asset_id',
  'channel_id', 'section_id', 'sort_order', 'visible', 'owner', 'pinned',
  'generated_at', 'snapshot_count', 'tmdb_id', 'deleted_at',
] as const;

export function insertCollection(db: Db, input: CollectionInput): number {
  const ts = now();
  return insertRow(db, 'collection', {
    ...input,
    type: input.type ?? 'list',
    source: input.source ?? 'manual',
    layout: input.layout ?? 'rail',
    cover_mode: input.cover_mode ?? 'collage',
    owner: input.owner ?? 'system',
    visible: b(input.visible ?? true) ?? 1,
    pinned: b(input.pinned ?? false) ?? 0,
    created_at: ts,
    updated_at: ts,
  });
}

export function getCollection(db: Db, id: number): CollectionRow | null {
  return (
    (db.prepare('SELECT * FROM collection WHERE id = ?').get(id) as unknown as CollectionRow) ?? null
  );
}

export function updateCollection(db: Db, id: number, patch: Partial<CollectionInput>): boolean {
  return updateRow(db, 'collection', id, { ...patch, updated_at: now() }, COLLECTION_COLUMNS);
}

export function softDeleteCollection(db: Db, id: number): boolean {
  return updateRow(db, 'collection', id, { deleted_at: now() }, COLLECTION_COLUMNS);
}

export function hardDeleteCollection(db: Db, id: number): boolean {
  return db.prepare('DELETE FROM collection WHERE id = ?').run(id).changes > 0;
}

/** ★ 频道大厅编排：取某频道下可见的合集，按 sort_order */
export function listCollectionsByChannel(
  db: Db,
  channelId: string,
): CollectionRow[] {
  return db
    .prepare(
      `SELECT * FROM collection
        WHERE channel_id = ? AND visible = 1 AND deleted_at IS NULL
        ORDER BY sort_order, id`,
    )
    .all(channelId) as unknown as CollectionRow[];
}

export function listCollections(db: Db, opts: { owner?: CollectionRow['owner'] } = {}): CollectionRow[] {
  if (opts.owner) {
    return db
      .prepare(
        'SELECT * FROM collection WHERE owner = ? AND deleted_at IS NULL ORDER BY sort_order, id',
      )
      .all(opts.owner) as unknown as CollectionRow[];
  }
  return db
    .prepare('SELECT * FROM collection WHERE deleted_at IS NULL ORDER BY channel_id, sort_order, id')
    .all() as unknown as CollectionRow[];
}

// ------------------------------------------------------------- 合集成员

export function addCollectionItem(
  db: Db,
  collectionId: number,
  workId: number,
  sortOrder = 0,
  note: string | null = null,
): void {
  db.prepare(
    `INSERT INTO collection_item (collection_id, work_id, sort_order, note, added_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(collection_id, work_id) DO UPDATE SET sort_order = excluded.sort_order`,
  ).run(collectionId, workId, sortOrder, note, now());
}

export function removeCollectionItem(db: Db, collectionId: number, workId: number): boolean {
  return (
    db
      .prepare('DELETE FROM collection_item WHERE collection_id = ? AND work_id = ?')
      .run(collectionId, workId).changes > 0
  );
}

export function listCollectionItems(db: Db, collectionId: number): CollectionItemRow[] {
  return db
    .prepare(
      'SELECT * FROM collection_item WHERE collection_id = ? ORDER BY sort_order, work_id',
    )
    .all(collectionId) as unknown as CollectionItemRow[];
}

/** 某合集有多少部作品（展示"N 部作品"） */
export function countCollectionItems(db: Db, collectionId: number): number {
  const row = db
    .prepare('SELECT count(*) AS n FROM collection_item WHERE collection_id = ?')
    .get(collectionId) as unknown as { n: number };
  return row.n;
}

/**
 * 整体替换成员（AI 合集重新生成 / 用户重排顺序）。
 * 单事务内先清后写，中途失败整体回滚，不会留下半份合集。
 */
export function setCollectionItems(db: Db, collectionId: number, workIds: number[]): void {
  tx(db, () => {
    db.prepare('DELETE FROM collection_item WHERE collection_id = ?').run(collectionId);
    const stmt = db.prepare(
      'INSERT INTO collection_item (collection_id, work_id, sort_order, added_at) VALUES (?, ?, ?, ?)',
    );
    const ts = now();
    workIds.forEach((workId, i) => stmt.run(collectionId, workId, i, ts));
  });
}

/** 记录最近一次解出的时间与条数（观测用，不承载数据） */
export function markGenerated(db: Db, collectionId: number, count: number): boolean {
  return updateRow(db, 'collection', collectionId, {
    generated_at: now(),
    snapshot_count: count,
    updated_at: now(),
  }, COLLECTION_COLUMNS);
}
