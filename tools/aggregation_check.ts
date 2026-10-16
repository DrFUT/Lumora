#!/usr/bin/env node
/**
 * MyCinema · 聚合查询层（P9 Step 4 · L3）验收脚本
 *
 * 覆盖：树结构 / 数据完整性（不剔除）/ 批量装配（genres·favorite·poster·progress）/
 *       ★ 查询次数预算（每频道 ≤ 10）/ ★ 不产出 UI 专属字段 / P0 + P1 七个函数。
 *
 * 运行（零依赖）：
 *   node --experimental-strip-types --experimental-sqlite tools/aggregation_check.ts
 *
 * 退出码 0 = 全通过。
 *
 * ★ 本脚本**不做视觉回归**（设计稿 §5.4：L3 先于 L4，rule 合集此刻解不出条目，
 *   大厅必然缺内容 —— 视觉回归放在第 6 步 UI 接入之后）。
 */

import { openDb, schemaVersion, now } from '../repository/db.ts';
import type { Db } from '../repository/db.ts';
import { seedSystemChannels, updateChannel } from '../repository/channel.ts';
import { insertWork, updateWork, softDeleteWork } from '../repository/work.ts';
import type { WorkInput } from '../repository/work.ts';
import { insertAsset } from '../repository/asset.ts';
import { upsertArtwork } from '../repository/artwork.ts';
import {
  insertCollection, addCollectionItem, updateCollection, softDeleteCollection,
} from '../repository/collection.ts';
import { insertSection } from '../repository/section.ts';
import { insertMediaFile } from '../repository/media_file.ts';
import { upsertState } from '../repository/playback.ts';
import type { CollectionRow, WorkRow } from '../repository/types.ts';
import {
  loadChannelTree, loadFeaturedWorks, loadCollectionItems,
  loadContinueWorks, loadAlbums, countLibraryStats, loadWorksByPredicate,
  DEFAULT_POSTER,
} from '../service/aggregation.ts';
import type { ItemResolver } from '../service/aggregation.ts';

let pass = 0;
const fails: string[] = [];

function ok(msg: string): void { pass += 1; console.log(`  [PASS] ${msg}`); }
function fail(msg: string): void { fails.push(msg); console.log(`  [FAIL] ${msg}`); }
function expect(label: string, cond: boolean): void { cond ? ok(label) : fail(label); }

// ------------------------------------------------------------ 查询次数计数器

let queryCount = 0;

/** ★ 用实例属性遮蔽 `db.prepare` —— 生产代码里**不加**任何计数钩子 */
function instrument(db: Db): void {
  const orig = db.prepare.bind(db);
  (db as unknown as { prepare: unknown }).prepare = ((sql: string) => {
    queryCount += 1;
    return orig(sql);
  }) as unknown as Db['prepare'];
}

function counted<T>(fn: () => T): { value: T; n: number } {
  queryCount = 0;
  const value = fn();
  return { value, n: queryCount };
}

// ------------------------------------------------------------------ seed 辅助

function mkWork(
  db: Db,
  title: string,
  patch: Partial<WorkInput> = {},
  kind: WorkRow['kind'] = 'movie',
): number {
  return insertWork(db, { kind, title, ...patch });
}

/** kind+slug 唯一 → 已存在则复用（一部作品的标签会被多部共享） */
function ensureMetadata(db: Db, kind: string, slug: string, label: string, sortOrder: number | null): number {
  const hit = db
    .prepare('SELECT id FROM metadata WHERE kind = ? AND slug = ?')
    .get(kind, slug) as unknown as { id: number } | undefined;
  if (hit) return hit.id;
  const r = db
    .prepare('INSERT INTO metadata (kind, slug, label, sort_order, created_at) VALUES (?,?,?,?,?)')
    .run(kind, slug, label, sortOrder, now());
  return Number(r.lastInsertRowid);
}

function linkMetadata(db: Db, workId: number, metadataId: number): void {
  db.prepare('INSERT INTO work_metadata (work_id, metadata_id) VALUES (?,?)').run(workId, metadataId);
}

function addGenre(db: Db, workId: number, slug: string, label: string, sortOrder: number): void {
  linkMetadata(db, workId, ensureMetadata(db, 'genre', slug, label, sortOrder));
}

function addMetadataOfKind(db: Db, workId: number, kind: string, slug: string, label: string): void {
  linkMetadata(db, workId, ensureMetadata(db, kind, slug, label, null));
}

let favoriteListId = 0;
function ensureFavoriteList(db: Db): number {
  if (favoriteListId === 0) {
    const ts = now();
    const r = db
      .prepare('INSERT INTO user_list (kind, name, sort_order, created_at, updated_at) VALUES (?,?,?,?,?)')
      .run('favorite', '收藏', 0, ts, ts);
    favoriteListId = Number(r.lastInsertRowid);
  }
  return favoriteListId;
}

function markFavorite(db: Db, workId: number): void {
  db.prepare('INSERT INTO user_list_item (user_list_id, work_id, added_at) VALUES (?,?,?)')
    .run(ensureFavoriteList(db), workId, now());
}

function attachPoster(db: Db, workId: number, tier = DEFAULT_POSTER.tier): number {
  const assetId = insertAsset(db, { kind: 'poster', origin: 'generated', width: 400, height: 600 });
  upsertArtwork(db, {
    asset_id: assetId, tier, width: DEFAULT_POSTER.width, height: DEFAULT_POSTER.height,
    status: 'ready',
  });
  updateWork(db, workId, { poster_asset_id: assetId });
  return assetId;
}

function addFile(db: Db, workId: number, name: string): number {
  return insertMediaFile(db, {
    rel_path: `m/${name}.mkv`, file_name: `${name}.mkv`, work_id: workId, is_primary: true,
  });
}

// ------------------------------------------------------------------------ 主流程

function main(): number {
  const db = openDb();
  instrument(db);

  console.log('\n=== 0. 环境 ===');
  expect(`schema >= 7（实际 ${schemaVersion(db)}）`, schemaVersion(db) >= 7);
  seedSystemChannels(db);

  // ---- 作品 ----
  const wA = mkWork(db, 'A · 星际穿越', { year: 2014, rating: 9.3 });
  const wB = mkWork(db, 'B · 沙丘', { year: 2021, rating: 8.0 });
  const wC = mkWork(db, 'C · 花样年华', { year: 2000, rating: 8.6 });
  const wD = mkWork(db, 'D · 银翼杀手', { year: 1982, rating: 8.2 });
  const wHidden = mkWork(db, 'E · 软删作品', { year: 1999, rating: 7.0 });
  const wAnime = mkWork(db, 'F · 某动画', { year: 2015, rating: 8.0 }, 'anime');

  // featured 标记放在 seed 里 —— 让 §6 的查询计数测到"有数据"的真实路径
  updateWork(db, wA, { featured: true, featured_order: 2 });
  updateWork(db, wD, { featured: true, featured_order: 1 });

  addGenre(db, wA, 'sci-fi', '科幻', 1);
  addGenre(db, wA, 'adventure', '冒险', 2);
  addMetadataOfKind(db, wA, 'country', 'us', '美国');   // ★ 非 genre 不得混入
  addGenre(db, wB, 'sci-fi', '科幻', 1);
  markFavorite(db, wA);
  attachPoster(db, wA);
  attachPoster(db, wB);
  // wC 有 asset 但**没有** poster 变体 → poster 应为 null，不编造
  const assetC = insertAsset(db, { kind: 'poster', origin: 'generated' });
  updateWork(db, wC, { poster_asset_id: assetC });
  // wD 完全没有 poster_asset_id → null

  // ---- 频道 / 栏目 / 合集 ----
  updateChannel(db, 'movie', { hero: JSON.stringify([wC, wA, 999999]) }); // 含一个不存在的 id

  const secA = insertSection(db, { channel_id: 'movie', name: '正在热映', kind: 'system', sort_order: 1 });
  const secB = insertSection(db, { channel_id: 'movie', name: '科幻精选', kind: 'custom', sort_order: 2 });
  const secEmpty = insertSection(db, { channel_id: 'movie', name: '空栏目', kind: 'custom', sort_order: 3 });
  const secHidden = insertSection(db, {
    channel_id: 'movie', name: '隐藏栏目', kind: 'custom', sort_order: 4, visible: false,
  });

  const colManual = insertCollection(db, {
    name: '手选合集', channel_id: 'movie', section_id: secA, source: 'manual', sort_order: 1,
  });
  addCollectionItem(db, colManual, wA, 0);
  addCollectionItem(db, colManual, wB, 1);
  addCollectionItem(db, colManual, wC, 2);

  const colManual2 = insertCollection(db, {
    name: '手选合集 2', channel_id: 'movie', section_id: secB, source: 'manual', sort_order: 2,
  });
  addCollectionItem(db, colManual2, wD, 0);

  const colRule = insertCollection(db, {
    name: '高分规则合集', channel_id: 'movie', section_id: secB, source: 'rule', sort_order: 3,
    filter: JSON.stringify({ all: [{ f: 'rating', op: '>=', v: 8.5 }] }),
  });

  const colEmpty = insertCollection(db, {
    name: '空合集', channel_id: 'movie', section_id: secA, source: 'ai', sort_order: 4,
  });

  const colUncat = insertCollection(db, {
    name: '未归类合集', channel_id: 'movie', section_id: null, source: 'manual', sort_order: 5,
  });
  addCollectionItem(db, colUncat, wB, 0);

  const colHidden = insertCollection(db, {
    name: '隐藏合集', channel_id: 'movie', section_id: secA, source: 'manual', sort_order: 6,
    visible: false,
  });

  const colDeleted = insertCollection(db, {
    name: '软删合集', channel_id: 'movie', section_id: secA, source: 'manual', sort_order: 7,
  });
  softDeleteCollection(db, colDeleted);
  const colOtherChannel = insertCollection(db, {
    name: '别的频道', channel_id: 'anime', source: 'manual', sort_order: 1,
  });
  addCollectionItem(db, colOtherChannel, wA, 0);

  const colPinned = insertCollection(db, {
    name: '置顶专辑', channel_id: null, source: 'manual', owner: 'user', pinned: true, sort_order: 1,
  });
  addCollectionItem(db, colPinned, wA, 0);
  addCollectionItem(db, colPinned, wC, 1);

  // ---- 播放进度 ----
  const fA = addFile(db, wA, 'a-4k');
  const fA2 = addFile(db, wA, 'a-1080p');
  upsertState(db, {
    media_file_id: fA, work_id: wA, position_sec: 600, duration_sec: 6000,
    completed: false, last_played_at: 1000,
  });
  upsertState(db, {
    media_file_id: fA2, work_id: wA, position_sec: 120, duration_sec: 6000,
    completed: false, last_played_at: 3000,   // ★ 更近 → 应被选中
  });
  const fB = addFile(db, wB, 'b');
  upsertState(db, {
    media_file_id: fB, work_id: wB, position_sec: 900, duration_sec: 3000,
    completed: false, last_played_at: 2000,
  });
  const fD = addFile(db, wD, 'd');
  upsertState(db, {
    media_file_id: fD, work_id: wD, position_sec: 3000, duration_sec: 3000,
    completed: true, last_played_at: 5000,   // ★ 看完 → 不进继续观看
  });

  // ---------------------------------------------------------------- 1. 树结构
  console.log('\n=== 1. loadChannelTree · 树结构 ===');
  const tree = loadChannelTree(db, 'movie');
  expect('频道存在 → 返回树', tree !== null);
  if (!tree) return finish();

  expect(`可见栏目 3 个（隐藏的不算）: ${tree.sections.length}`, tree.sections.length === 3);
  expect('栏目按 sort_order 有序',
    tree.sections.map((s) => s.section.sort_order).join(',') === '1,2,3');
  expect('栏目名顺序 = 正在热映/科幻精选/空栏目',
    tree.sections.map((s) => s.section.name).join('/') === '正在热映/科幻精选/空栏目');

  const secAIds = tree.sections[0]!.collections.map((b) => b.collection.id);
  expect('栏目 A 下挂 2 个可见合集', secAIds.length === 2
    && secAIds.includes(colManual) && secAIds.includes(colEmpty));
  expect('栏目 B 下挂 2 个（手选 2 + 规则）',
    tree.sections[1]!.collections.length === 2);
  expect('★ 空栏目保留（不剔除）', tree.sections[2]!.collections.length === 0);
  expect('★ 空合集保留（不剔除）',
    tree.collections.some((b) => b.collection.id === colEmpty && b.itemCount === 0));

  expect('平铺 collections = 全部可见合集（5）', tree.collections.length === 5);
  expect('隐藏合集不在默认结果里',
    !tree.collections.some((b) => b.collection.id === colHidden));
  expect('软删合集不在结果里',
    !tree.collections.some((b) => b.collection.id === colDeleted));
  expect('别的频道的合集不串台',
    !tree.collections.some((b) => b.collection.id === colOtherChannel));

  expect('未归类 = section_id IS NULL（1 个）',
    tree.uncategorized.length === 1 && tree.uncategorized[0]!.collection.id === colUncat);
  expect('★ 未归类与平铺是同一批对象（不重复造）',
    tree.uncategorized[0] === tree.collections.find((b) => b.collection.id === colUncat));

  console.log('\n=== 2. visibleOnly = false（管理面板口径）===');
  const treeAll = loadChannelTree(db, 'movie', { visibleOnly: false });
  expect('含隐藏栏目（4 个）', treeAll?.sections.length === 4);
  expect('含隐藏合集', Boolean(treeAll?.collections.some((b) => b.collection.id === colHidden)));
  expect('仍不含软删合集',
    !(treeAll?.collections.some((b) => b.collection.id === colDeleted) ?? true));

  // ---------------------------------------------------------------- 3. items
  console.log('\n=== 3. 成员装配 ===');
  const manual = tree.collections.find((b) => b.collection.id === colManual)!;
  expect('manual 合集 3 条', manual.items.length === 3);
  expect('顺序 = collection_item.sort_order',
    manual.items.map((b) => b.work.id).join(',') === [wA, wB, wC].join(','));
  expect('itemCount = 3', manual.itemCount === 3);

  const limited = loadChannelTree(db, 'movie', { limitPerCollection: 2 })!;
  const limitedManual = limited.collections.find((b) => b.collection.id === colManual)!;
  expect('limitPerCollection 生效 → items 2 条', limitedManual.items.length === 2);
  expect('★ itemCount 不受 limit 影响，仍是 3', limitedManual.itemCount === 3);

  const ruleBundle = tree.collections.find((b) => b.collection.id === colRule)!;
  expect('★ rule 合集无 resolver → items 空（中间态，非 bug）', ruleBundle.items.length === 0);
  expect('rule 合集 itemCount = 0', ruleBundle.itemCount === 0);

  // L4 注入：一条 UNION ALL 的批量解算（测试里直接回静态结果，模拟"1 次查询"）
  const resolverStub: ItemResolver = (cols) => {
    const m = new Map<number, number[]>();
    for (const c of cols) if (c.id === colRule) m.set(c.id, [wA, wC]);
    return m;
  };
  /**
   * 模拟 L4 的真实形态：**N 个 filter → 一条 UNION ALL**（1 次查询解出所有 rule 合集）。
   * 这里只有 1 个 rule 合集，但走的是同一条"批量"路径。
   */
  const resolverQuery: ItemResolver = (cols) => {
    const m = new Map<number, number[]>();
    if (cols.length === 0) return m;
    const rows = db
      .prepare('SELECT ? AS cid, id FROM work WHERE deleted_at IS NULL AND rating >= ? ORDER BY id LIMIT ?')
      .all(cols[0]!.id, 8.5, 20) as unknown as { cid: number; id: number }[];
    for (const r of rows) {
      const arr = m.get(r.cid);
      if (arr) arr.push(r.id);
      else m.set(r.cid, [r.id]);
    }
    return m;
  };

  const withRule = loadChannelTree(db, 'movie', { itemResolver: resolverQuery })!;
  const ruleResolved = withRule.collections.find((b) => b.collection.id === colRule)!;
  expect('注入 resolver 后 rule 合集有条目',
    ruleResolved.items.map((b) => b.work.id).join(',') === [wA, wC].join(','));
  expect('resolver 不影响 manual 合集',
    withRule.collections.find((b) => b.collection.id === colManual)!.items.length === 3);

  // 软删作品：先下架、再挂进合集 —— 模拟"作品已删但成员行还在"的真实脏数据
  softDeleteWork(db, wHidden);
  addCollectionItem(db, colManual, wHidden, 9);
  const afterAddHidden = loadChannelTree(db, 'movie')!;
  const manual2 = afterAddHidden.collections.find((b) => b.collection.id === colManual)!;
  expect('★ itemCount 记实际条数（4）', manual2.itemCount === 4);
  expect('★ 软删作品被过滤，items 仍 3 条', manual2.items.length === 3);

  // ---------------------------------------------------------------- 4. hero
  console.log('\n=== 4. Hero ===');
  expect(`hero 保持 JSON 顺序（C,A）: ${tree.hero.map((b) => b.work.title).join('|')}`,
    tree.hero.map((b) => b.work.id).join(',') === [wC, wA].join(','));
  expect('hero 里不存在的 id 被跳过', tree.hero.length === 2);

  updateChannel(db, 'movie', { hero: '{坏 JSON' });
  const badHero = loadChannelTree(db, 'movie')!;
  expect('坏 JSON → hero 为空，不抛错', badHero.hero.length === 0);
  updateChannel(db, 'movie', { hero: JSON.stringify([wC, wA, 999999]) });

  // ------------------------------------------------------------- 5. WorkBundle
  console.log('\n=== 5. WorkBundle 装配 ===');
  const bA = tree.collections.find((b) => b.collection.id === colManual)!.items[0]!;
  expect('★ 顶层键恰好 5 个（无 UI 字段）',
    Object.keys(bA).sort().join(',') === 'favorite,genres,poster,progress,work');
  expect('genres = 中文标签，按 sort_order', bA.genres.join(',') === '科幻,冒险');
  expect('★ 非 genre 的 metadata 不混入', !bA.genres.includes('美国'));
  expect('favorite = true', bA.favorite === true);
  expect('poster 命中（tier/w/h 匹配）', bA.poster !== null && bA.poster.tier === 'poster');
  expect('★ progress 取最近一条（position 120）', bA.progress?.position_sec === 120);

  const bB = tree.collections.find((b) => b.collection.id === colManual)!.items[1]!;
  expect('未收藏 → false', bB.favorite === false);
  expect('★ 无 poster_asset_id → poster null（不编造）',
    tree.collections.find((b) => b.collection.id === colManual2)!.items[0]!.poster === null);

  const bC = tree.hero[0]!;
  expect('有 asset 但无 poster 变体 → poster null', bC.poster === null);
  expect('无进度 → progress null', bC.progress === null);
  expect('无 genres → []（不是 undefined）', Array.isArray(bC.genres) && bC.genres.length === 0);

  // ------------------------------------------------------- 6. ★ 查询次数预算
  console.log('\n=== 6. 查询次数预算（每频道 ≤ 10）===');
  const c1 = counted(() => loadChannelTree(db, 'movie'));
  expect(`无 resolver = ${c1.n} 次（设计值 9）`, c1.n === 9);
  expect('★ ≤ 10 达成', c1.n <= 10);

  const c2 = counted(() => loadChannelTree(db, 'movie', { itemResolver: resolverQuery }));
  expect(`★ 注入 resolver 后 = ${c2.n} 次（设计值 10：L3 自身 9 + L4 解算 1）`, c2.n === 10);
  expect('★ ≤ 10 达成（含规则解算）', c2.n <= 10);

  const c3 = counted(() => loadFeaturedWorks(db, 20));
  expect(`loadFeaturedWorks = ${c3.n} 次（≤5）`, c3.n <= 5);
  const c4 = counted(() => loadCollectionItems(db, colManual));
  expect(`loadCollectionItems = ${c4.n} 次（≤7）`, c4.n <= 7);
  const c5 = counted(() => loadContinueWorks(db, 20));
  expect(`loadContinueWorks = ${c5.n} 次（≤5）`, c5.n <= 5);
  const c6 = counted(() => countLibraryStats(db));
  expect(`countLibraryStats = ${c6.n} 次（=2）`, c6.n === 2);
  const c7 = counted(() => loadWorksByPredicate(db, { sql: 'rating >= ?', params: [8.5] }));
  expect(`loadWorksByPredicate = ${c7.n} 次（≤5）`, c7.n <= 5);
  const c8 = counted(() => loadAlbums(db));
  expect(`loadAlbums = ${c8.n} 次（≤7）`, c8.n <= 7);

  // ------------------------------------------------------ 7. ★ 无 UI 专属字段
  console.log('\n=== 7. 不产出 UI 专属字段 ===');
  expect('work.id 是数字（无 movie: 前缀）', typeof bA.work.id === 'number');
  expect('channel.id 是原始语义 id（"movie"）', tree.channel.id === 'movie');
  expect('work 行里没有 quality 字段', !('quality' in (bA.work as object)));
  expect('work 行里没有 palette 字段（只有 asset 有）', !('palette' in (bA.work as object)));
  expect('Bundle 里没有 quality', !('quality' in (bA as object)));
  expect('Bundle 里没有 palette', !('palette' in (bA as object)));
  expect('Bundle 里没有 percent / progressPct', !('percent' in (bA as object)));
  expect('★ 树的键恰好 5 个（channel/hero/sections/collections/uncategorized）',
    Object.keys(tree).sort().join(',') === 'channel,collections,hero,sections,uncategorized');
  expect('★ 不含废弃字段 scope 之外的 UI 形状（无 moreLabel 之类）',
    !('moreLabel' in (tree as object)) && !('heroItems' in (tree as object)));

  // ------------------------------------------------------------------ 8. P0/P1
  console.log('\n=== 8. P0 / P1 其余函数 ===');
  const feat = loadFeaturedWorks(db, 20);
  expect(`heroWorks 只取 featured（2 部）`, feat.length === 2);
  expect('按 featured_order 排序（D 在前）', feat[0]!.work.id === wD);

  const colItems = loadCollectionItems(db, colManual);
  expect('collectionItems 返回 collection', colItems?.collection.id === colManual);
  expect('collectionItems items 3 条', colItems?.items.length === 3);
  expect('不存在的合集 → null', loadCollectionItems(db, 999999) === null);
  const ruleItems = loadCollectionItems(db, colRule, { itemResolver: resolverStub });
  expect('rule 合集注入后能取到条目', ruleItems?.items.length === 2);

  const cont = loadContinueWorks(db, 20);
  expect(`继续观看 2 部（看完的不算）: ${cont.length}`, cont.length === 2);
  expect('按最近播放倒序（A 3000 > B 2000）', cont[0]!.work.id === wA && cont[1]!.work.id === wB);
  expect('★ 同作品多版本去重（A 只出现一次）',
    cont.filter((b) => b.work.id === wA).length === 1);
  expect('继续观看带 progress', cont[0]!.progress !== null);

  const albums = loadAlbums(db);
  expect(`专辑 = pinned 或 owner=user（1 个）: ${albums.length}`, albums.length === 1);
  expect('专辑含作品', albums[0]?.works.length === 2);
  expect('专辑保持合集行', albums[0]?.collection.id === colPinned);

  const stats = countLibraryStats(db);
  expect(`统计总数（wHidden 已软删 → 5）: ${stats.total}`, stats.total === 5);
  expect('byKind 有 movie = 4', stats.byKind['movie'] === 4);
  expect(`byKind 有 anime = 1（wAnime）: ${stats.byKind['anime']}`, stats.byKind['anime'] === 1);
  softDeleteWork(db, wD);
  const stats2 = countLibraryStats(db);
  expect(`再软删一部 → 4: ${stats2.total}`, stats2.total === 4);
  expect('软删后 byKind 同步', stats2.byKind['movie'] === 3);

  // A1 阈值 8.5（用户 2026-09-27 裁决）
  const top = loadWorksByPredicate(db, { sql: 'rating >= ?', params: [8.5] });
  expect(`★ A1 阈值 8.5 → 2 部（A 9.3 / C 8.6）: ${top.map((b) => b.work.rating).join(',')}`,
    top.length === 2 && top.every((b) => (b.work.rating ?? 0) >= 8.5));
  const emptyPred = loadWorksByPredicate(db, { sql: '   ', params: [] });
  expect('空谓词 → 退化为全量（受 limit 约束，此时 4 部）', emptyPred.length === 4);
  const injected = loadWorksByPredicate(
    db, { sql: 'title = ?', params: ["' OR 1=1 --"] },
  );
  expect('★ 参数是绑定的，注入串当普通字符串匹配 → 0 条', injected.length === 0);

  return finish();
}

function finish(): number {
  console.log('\n' + '='.repeat(60));
  console.log(`PASS ${pass} / FAIL ${fails.length}`);
  for (const f of fails) console.log(`  x ${f}`);
  console.log('='.repeat(60));
  return fails.length > 0 ? 1 : 0;
}

process.exit(main());
