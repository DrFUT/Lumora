/**
 * Repository · channel（一级频道）
 *
 * 依据：docs/adr/ADR-0003
 *  - 主键是 **TEXT**（语义 id：'movie' / 'anime' / 用户自建 slug），不是自增整数
 *  - kind = system | custom
 *  - **system 频道不可删除** —— 本层做安全网拦截，Service 层负责转成用户可见提示
 *    （数据库不做约束：约束只会抛泛化错误，给不出"默认频道不可删除"这样的提示）
 */

import type { Db } from './db.ts';
import { insertRow, now, tx, updateRow } from './db.ts';
import type { ChannelRow } from './types.ts';

/** 默认 system 频道。顺序即一级导航顺序（首页由 UI 固定排在首位，不入库）。 */
export const SYSTEM_CHANNELS: readonly Pick<ChannelRow, 'id' | 'name'>[] = [
  { id: 'movie', name: '电影' },
  { id: 'series', name: '剧集' },
  { id: 'documentary', name: '纪录片' },
  { id: 'anime', name: '动漫' },
  { id: 'variety', name: '综艺' },
  { id: 'other', name: '其他' },
];

const CHANNEL_COLUMNS = [
  'name', 'kind', 'scope', 'hero', 'more_label', 'all_label',
  'theme', 'atmosphere', 'visible', 'sort_order',
] as const;

/** 删除 system 频道时抛出。Service 层应捕获并给出用户可见提示。 */
export class SystemChannelError extends Error {
  constructor(id: string) {
    super(`默认频道不可删除：${id}`);
    this.name = 'SystemChannelError';
  }
}

/** 重命名 system 频道时抛出。 */
export class SystemChannelRenameError extends Error {
  constructor(id: string) {
    super(`默认频道名称不可修改：${id}`);
    this.name = 'SystemChannelRenameError';
  }
}

/**
 * 写入默认 system 频道（幂等）。
 * ★ 迁移里刻意不写 seed —— 数据归数据层，schema 归 schema。
 * @returns 本次实际新增的条数（已存在则返回 0）
 */
export function seedSystemChannels(db: Db): number {
  const ts = now();
  let inserted = 0;
  tx(db, () => {
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO channel (id, name, kind, scope, theme, visible, sort_order, created_at, updated_at)
       VALUES (@id, @name, 'system', @scope, 'neutral', 1, @sort_order, @ts, @ts)`,
    );
    SYSTEM_CHANNELS.forEach((ch, i) => {
      const r = stmt.run({
        id: ch.id,
        name: ch.name,
        scope: JSON.stringify({ kind: ch.id }),
        sort_order: i + 1,
        ts,
      });
      inserted += Number(r.changes);
    });
  });
  return inserted;
}

export interface ChannelInput {
  id: string;
  name: string;
  kind?: ChannelRow['kind'];
  scope?: string | null;
  hero?: string | null;
  more_label?: string | null;
  all_label?: string | null;
  theme?: ChannelRow['theme'];
  atmosphere?: string | null;
  visible?: boolean;
  sort_order?: number;
}

export function insertChannel(db: Db, input: ChannelInput): string {
  const ts = now();
  insertRow(db, 'channel', {
    ...input,
    kind: input.kind ?? 'custom',
    theme: input.theme ?? 'neutral',
    created_at: ts,
    updated_at: ts,
  });
  return input.id;
}

export function getChannel(db: Db, id: string): ChannelRow | null {
  return (db.prepare('SELECT * FROM channel WHERE id = ?').get(id) as unknown as ChannelRow) ?? null;
}

/** 全部频道（含隐藏），按 sort_order */
export function listChannels(db: Db): ChannelRow[] {
  return db.prepare('SELECT * FROM channel ORDER BY sort_order, id').all() as unknown as ChannelRow[];
}

/** ★ 导航派生：可见频道按 order 排序。UI 拿这个渲染一级导航。 */
export function listVisibleChannels(db: Db): ChannelRow[] {
  return db
    .prepare('SELECT * FROM channel WHERE visible = 1 ORDER BY sort_order, id')
    .all() as unknown as ChannelRow[];
}

export function updateChannel(
  db: Db,
  id: string,
  patch: Partial<ChannelInput>,
): boolean {
  return updateRow(db, 'channel', id, { ...patch, updated_at: now() }, CHANNEL_COLUMNS);
}

/** 重命名。★ 只允许 custom —— system 名称属于默认产品结构。 */
export function renameChannel(db: Db, id: string, name: string): boolean {
  const ch = getChannel(db, id);
  if (!ch) return false;
  if (ch.kind === 'system') throw new SystemChannelRenameError(id);
  return updateRow(db, 'channel', id, { name, updated_at: now() }, CHANNEL_COLUMNS);
}

/** 显示 / 隐藏（system 频道可以隐藏，但不能删） */
export function setChannelVisible(db: Db, id: string, visible: boolean): boolean {
  return updateRow(db, 'channel', id, {
    visible: visible ? 1 : 0,
    updated_at: now(),
  }, CHANNEL_COLUMNS);
}

/** 拖动排序：传入排好序的 id 列表，整体重写 sort_order */
export function reorderChannels(db: Db, orderedIds: string[]): void {
  tx(db, () => {
    const stmt = db.prepare(
      'UPDATE channel SET sort_order = ?, updated_at = ? WHERE id = ?',
    );
    const ts = now();
    orderedIds.forEach((id, i) => {
      stmt.run(i + 1, ts, id);
    });
  });
}

/**
 * 删除频道。★ system 直接抛错，不静默失败。
 * 删除 custom 频道时，其下 collection 的处理策略为应用层决定（Q-b，倾向级联）。
 */
export function deleteChannel(db: Db, id: string): boolean {
  const ch = getChannel(db, id);
  if (!ch) return false;
  if (ch.kind === 'system') throw new SystemChannelError(id);
  return db.prepare('DELETE FROM channel WHERE id = ?').run(id).changes > 0;
}

/** 取下一个可用的 custom 频道 id（避免与 system 或已有 custom 撞名） */
export function nextCustomChannelId(db: Db, base: string): string {
  const taken = new Set(listChannels(db).map((c) => c.id));
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}-${i}`)) i += 1;
  return `${base}-${i}`;
}
