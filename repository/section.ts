/**
 * Repository · section（频道内栏目）
 *
 * 依据：docs/adr/ADR-0005（Section 模型）+ docs/SECTION_MODEL_CONFIRMED.md §9.1
 * 迁移：src-tauri/migrations/0007_section.sql
 *
 * ★ 边界（改这个文件前必读）：
 *   · Section 只负责**页面布局组织** —— 有名称 / 有排序 / 可隐藏 / 可自定义
 *   · **本身不持有作品**：不持有 filter / items / layout / scope / hero / theme
 *     作品的聚合仍只由 collection 负责
 *   · 归属方向：section 持 `channel_id`（父）；channel 侧由 section 派生，
 *     **不存 sections[]**（避免双份真相）
 *   · **删栏目不删合集** —— 依赖 FK 的 `ON DELETE SET NULL`，
 *     合集落入「未归类区」（管理页可见 / 大厅不可见）
 *
 * ★ system 栏目不可删除 / 不可重命名 —— 本层做安全网拦截，
 *   Service 层负责转成用户可见提示（数据库不做约束：约束只会抛泛化错误）。
 *
 * ★ 跨频道校验（section.channel_id == collection.channel_id）属 **Service 层**，不在这里。
 */

import type { Db } from './db.ts';
import { insertRow, now, tx, updateRow } from './db.ts';
import type { CollectionRow, SectionRow } from './types.ts';

const SECTION_COLUMNS = [
  'name', 'subtitle', 'kind', 'sort_order', 'visible', 'collapsed',
] as const;

/** 删除 system 栏目时抛出。Service 层应捕获并给出用户可见提示。 */
export class SystemSectionError extends Error {
  constructor(id: number) {
    super(`默认栏目不可删除：${id}`);
    this.name = 'SystemSectionError';
  }
}

/** 重命名 system 栏目时抛出。 */
export class SystemSectionRenameError extends Error {
  constructor(id: number) {
    super(`默认栏目名称不可修改：${id}`);
    this.name = 'SystemSectionRenameError';
  }
}

export interface SectionInput {
  channel_id: string;
  name: string;
  subtitle?: string | null;
  kind?: SectionRow['kind'];
  sort_order?: number;
  visible?: boolean;
}

/** 新建栏目。@returns 新栏目的 id */
export function insertSection(db: Db, input: SectionInput): number {
  const ts = now();
  return insertRow(db, 'section', {
    ...input,
    kind: input.kind ?? 'custom',
    visible: input.visible === false ? 0 : 1,
    collapsed: 0,
    created_at: ts,
    updated_at: ts,
  });
}

export function getSection(db: Db, id: number): SectionRow | null {
  return (db.prepare('SELECT * FROM section WHERE id = ?').get(id) as unknown as SectionRow) ?? null;
}

/** 某频道的全部栏目（含隐藏），按 sort_order —— 设置「栏目管理」面板用 */
export function listSectionsByChannel(db: Db, channelId: string): SectionRow[] {
  return db
    .prepare('SELECT * FROM section WHERE channel_id = ? ORDER BY sort_order, id')
    .all(channelId) as unknown as SectionRow[];
}

/** ★ 大厅渲染用：某频道的可见栏目，按 sort_order */
export function listVisibleSectionsByChannel(db: Db, channelId: string): SectionRow[] {
  return db
    .prepare(
      'SELECT * FROM section WHERE channel_id = ? AND visible = 1 ORDER BY sort_order, id',
    )
    .all(channelId) as unknown as SectionRow[];
}

/** 某栏目下的可见合集，按 sort_order（★ 不含未归类区） */
export function listCollectionsBySection(db: Db, sectionId: number): CollectionRow[] {
  return db
    .prepare(
      `SELECT * FROM collection
        WHERE section_id = ? AND visible = 1 AND deleted_at IS NULL
        ORDER BY sort_order, id`,
    )
    .all(sectionId) as unknown as CollectionRow[];
}

/**
 * ★ 未归类区：属于该频道、但**没有挂在任何栏目下**的合集。
 *
 * 语义：`section_id IS NULL` 是**正常状态**，不是脏数据。
 * 管理页面可见、用户大厅**不渲染**。
 *
 * @param includeHidden 是否包含 visible = 0 的（管理面板应传 true）
 */
export function listUncategorizedCollections(
  db: Db,
  channelId: string,
  includeHidden = false,
): CollectionRow[] {
  const visibility = includeHidden ? '' : 'AND visible = 1';
  return db
    .prepare(
      `SELECT * FROM collection
        WHERE channel_id = ? AND section_id IS NULL AND deleted_at IS NULL ${visibility}
        ORDER BY sort_order, id`,
    )
    .all(channelId) as unknown as CollectionRow[];
}

export function updateSection(
  db: Db,
  id: number,
  patch: Partial<Omit<SectionInput, 'channel_id'>>,
): boolean {
  return updateRow(db, 'section', id, { ...patch, updated_at: now() }, SECTION_COLUMNS);
}

/** 重命名。★ 只允许 custom —— system 名称属于默认产品结构。 */
export function renameSection(db: Db, id: number, name: string): boolean {
  const sec = getSection(db, id);
  if (!sec) return false;
  if (sec.kind === 'system') throw new SystemSectionRenameError(id);
  return updateRow(db, 'section', id, { name, updated_at: now() }, SECTION_COLUMNS);
}

/** 显示 / 隐藏（system 栏目可以隐藏，但不能删） */
export function setSectionVisible(db: Db, id: number, visible: boolean): boolean {
  return updateRow(db, 'section', id, {
    visible: visible ? 1 : 0,
    updated_at: now(),
  }, SECTION_COLUMNS);
}

/** 拖动排序：传入排好序的 id 列表，整体重写 sort_order */
export function reorderSections(db: Db, orderedIds: number[]): void {
  tx(db, () => {
    const stmt = db.prepare('UPDATE section SET sort_order = ?, updated_at = ? WHERE id = ?');
    const ts = now();
    orderedIds.forEach((id, i) => {
      stmt.run(i + 1, ts, id);
    });
  });
}

/**
 * 删除栏目。★ system 直接抛错，不静默失败。
 *
 * ★★ 删栏目**不删合集**：依赖 `collection.section_id` 的 `ON DELETE SET NULL`，
 *     其下 collection 会落回未归类区（`listUncategorizedCollections`）。
 *     本函数不显式改 collection —— 交给 FK，避免漏改 / 双写。
 */
export function deleteSection(db: Db, id: number): boolean {
  const sec = getSection(db, id);
  if (!sec) return false;
  if (sec.kind === 'system') throw new SystemSectionError(id);
  return db.prepare('DELETE FROM section WHERE id = ?').run(id).changes > 0;
}
