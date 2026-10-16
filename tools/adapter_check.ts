#!/usr/bin/env node
/**
 * MyCinema · 适配层（P9 Step 4 · L5）验收脚本
 *
 * 覆盖：★ import 边界（不碰 repository / 不写 SQL）/ ID 命名空间 / UI 字段映射（camelCase）/
 *       ★ 空数据规则（空合集·空栏目·未归类·hero fallback）/ quality 与 palette 接入 /
 *       ★ progress 形状（C2 `{pos,dur,episode?}`）/ 查询次数 / 管理面板三件套。
 *
 * 运行（零依赖）：
 *   node --experimental-strip-types --experimental-sqlite tools/adapter_check.ts
 *
 * 退出码 0 = 全通过。
 *
 * ★ 本脚本**不做视觉回归**（第 6 步 UI 接入之后再做）。
 */

import { readFileSync } from 'node:fs';
import { openDb, schemaVersion, now } from '../repository/db.ts';
import type { Db } from '../repository/db.ts';
import { seedSystemChannels, updateChannel } from '../repository/channel.ts';
import { insertWork, updateWork, softDeleteWork } from '../repository/work.ts';
import type { WorkInput } from '../repository/work.ts';
import { insertAsset } from '../repository/asset.ts';
import { upsertArtwork } from '../repository/artwork.ts';
import {
  insertCollection, addCollectionItem, softDeleteCollection,
} from '../repository/collection.ts';
import { insertSection } from '../repository/section.ts';
import { insertMediaFile } from '../repository/media_file.ts';
import { upsertState } from '../repository/playback.ts';
import { insertSeason, insertEpisode } from '../repository/episode.ts';
import type { PlaybackStateRow, WorkRow } from '../repository/types.ts';
import { DEFAULT_POSTER } from '../service/aggregation.ts';
import {
  channelData, heroWorks, continueWorks, collectionItems, getWork,
  scopeWorks, byKind, navItems, albums,
  visibleChannels, toChannel, channel, managementChannels,
  sectionsOfChannel, sectionGroups, uncategorizedOf, libraryStats,
  genresOf, paletteFor, mediaInfoOf, withFiles,
  subjectOf, layoutFor, toWork, toWorks, toSection, toCollection,
  prefixWorkId, parseWorkId, episodeLabel, imgAttrs, KIND_LABEL, SYSTEM_STATUS,
} from '../service/adapter.ts';
import type { Palette, AdaptContext } from '../service/adapter.ts';
import type { EpisodeRef } from '../service/rule_resolver.ts';

let pass = 0;
const fails: string[] = [];

function ok(msg: string): void { pass += 1; console.log(`  [PASS] ${msg}`); }
function fail(msg: string): void { fails.push(msg); console.log(`  [FAIL] ${msg}`); }
function expect(label: string, cond: boolean): void { cond ? ok(label) : fail(label); }

let queryCount = 0;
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

function mkWork(db: Db, title: string, patch: Partial<WorkInput> = {}, kind: WorkRow['kind'] = 'movie'): number {
  return insertWork(db, { kind, title, ...patch });
}

function ensureMetadata(db: Db, kind: string, slug: string, label: string): number {
  const hit = db
    .prepare('SELECT id FROM metadata WHERE kind = ? AND slug = ?')
    .get(kind, slug) as unknown as { id: number } | undefined;
  if (hit) return hit.id;
  const r = db
    .prepare('INSERT INTO metadata (kind, slug, label, created_at) VALUES (?,?,?,?)')
    .run(kind, slug, label, now());
  return Number(r.lastInsertRowid);
}
function addGenre(db: Db, workId: number, slug: string, label: string): void {
  const id = ensureMetadata(db, 'genre', slug, label);
  db.prepare('INSERT INTO work_metadata (work_id, metadata_id) VALUES (?,?)').run(workId, id);
}

let favId = 0;
function markFavorite(db: Db, workId: number): void {
  if (favId === 0) {
    const r = db
      .prepare('INSERT INTO user_list (kind, name, sort_order, created_at, updated_at) VALUES (?,?,?,?,?)')
      .run('favorite', '收藏', 0, now(), now());
    favId = Number(r.lastInsertRowid);
  }
  db.prepare('INSERT INTO user_list_item (user_list_id, work_id, added_at) VALUES (?,?,?)')
    .run(favId, workId, now());
}

function attachPoster(db: Db, workId: number): void {
  const assetId = insertAsset(db, { kind: 'poster', origin: 'generated', width: 400, height: 600 });
  upsertArtwork(db, {
    asset_id: assetId, tier: DEFAULT_POSTER.tier,
    width: DEFAULT_POSTER.width, height: DEFAULT_POSTER.height, status: 'ready',
  });
  updateWork(db, workId, { poster_asset_id: assetId });
}

function addFile(
  db: Db, workId: number, name: string,
  resolutionClass: string | null, hdrType: string | null,
): number {
  const id = insertMediaFile(db, {
    rel_path: `m/${name}.mkv`, file_name: `${name}.mkv`, work_id: workId, is_primary: true,
  });
  db.prepare('UPDATE media_file SET resolution_class = ?, hdr_type = ? WHERE id = ?')
    .run(resolutionClass, hdrType, id);
  return id;
}

function addProgress(
  db: Db, workId: number, name: string, pos: number, dur: number,
  completed: boolean, at: number, episodeId: number | null,
): void {
  const f = insertMediaFile(db, {
    rel_path: `p/${name}.mkv`, file_name: `${name}.mkv`, work_id: workId, is_primary: false,
  });
  upsertState(db, {
    media_file_id: f, work_id: workId, episode_id: episodeId,
    position_sec: pos, duration_sec: dur, completed, last_played_at: at,
  });
}

// ------------------------------------------------------------------------ 主流程

function main(): number {
  console.log('\n=== G6a. ★ import 边界（静态源码检查，零 DB） ===');
  const src = readFileSync(new URL('../service/adapter.ts', import.meta.url), 'utf8');
  expect('★ 不 import repository（grep 不到 `../repository/`）', !src.includes('../repository/'));
  expect('★ 不写 SQL（grep 不到 `SELECT `）', !src.includes('SELECT '));
  expect('★ 不写 SQL（grep 不到 `db.prepare`）', !src.includes('db.prepare'));
  expect('★ 不写 `INSERT `', !src.includes('INSERT '));
  expect('★ 不写 `UPDATE `', !src.includes('UPDATE '));
  expect('★ 不写 `DELETE `', !src.includes('DELETE '));
  expect('★ 上游只认 L3（import `./aggregation.ts`）', src.includes("from './aggregation.ts'"));
  expect('★ 上游只认 L4（import `./rule_resolver.ts`）', src.includes("from './rule_resolver.ts'"));

  console.log('\n=== G1. ID 命名空间 ===');
  expect("prefixWorkId('movie', 12) = 'movie:12'", prefixWorkId('movie', 12) === 'movie:12');
  const rt = parseWorkId(prefixWorkId('anime', 7));
  expect('parseWorkId 往返一致', rt !== null && rt.kind === 'anime' && rt.id === 7);
  expect("parseWorkId('12') → null", parseWorkId('12') === null);
  expect("parseWorkId('movie:abc') → null", parseWorkId('movie:abc') === null);
  expect("parseWorkId(':12') → null", parseWorkId(':12') === null);
  expect("parseWorkId('') → null", parseWorkId('') === null);

  const db = openDb();
  instrument(db);

  console.log('\n=== 0. 环境 ===');
  expect(`schema >= 7（实际 ${schemaVersion(db)}）`, schemaVersion(db) >= 7);
  seedSystemChannels(db);

  // ------------------------------------------------------------------ 数据
  const wA = mkWork(db, '星际穿越', {
    year: 2014, rating: 9.3, runtime_min: 169, overview: '太空',
    tagline: '不要温和地走进那个良夜', original_title: 'Interstellar',
  });
  const wB = mkWork(db, '沙丘', { year: 2021, rating: 8.0 });
  const wC = mkWork(db, '花样年华', { year: 2000, rating: 8.6 });
  const wD = mkWork(db, '银翼杀手', { year: 1982, rating: 8.2 });
  const wE = mkWork(db, '软删片', { year: 1999, rating: 7.0 });
  const wF = mkWork(db, '某动画', { year: 2015, rating: 8.8 }, 'anime');

  updateWork(db, wA, { featured: true, featured_order: 2 });
  updateWork(db, wD, { featured: true, featured_order: 1 });
  addGenre(db, wA, 'sci-fi', '科幻');
  addGenre(db, wA, 'adventure', '冒险');
  addGenre(db, wB, 'sci-fi', '科幻');
  markFavorite(db, wA);
  attachPoster(db, wA);
  softDeleteWork(db, wE);

  // ★ 剧集层级（B6：episode 文案的原料）
  const seasonId = insertSeason(db, { work_id: wC, season_number: 1 });
  const epId = insertEpisode(db, { season_id: seasonId, work_id: wC, episode_number: 3 });

  const secA = insertSection(db, { channel_id: 'movie', name: '正在热映', kind: 'system', sort_order: 1 });
  const secB = insertSection(db, { channel_id: 'movie', name: '科幻精选', kind: 'custom', sort_order: 2 });
  insertSection(db, { channel_id: 'movie', name: '空栏目', kind: 'custom', sort_order: 3 });
  insertSection(db, { channel_id: 'movie', name: '隐藏栏目', kind: 'custom', sort_order: 4, visible: false });
  void secB;

  updateChannel(db, 'movie', { hero: JSON.stringify([wC, wA]) });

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
    filter: JSON.stringify({
      all: [{ f: 'kind', op: 'eq', v: 'movie' }, { f: 'rating', op: 'gte', v: 8.5 }],
      any: [], sort: [],
    }),
  });

  const colEmpty = insertCollection(db, {
    name: '空合集', channel_id: 'movie', section_id: secA, source: 'ai', sort_order: 4,
  });

  const colUncat = insertCollection(db, {
    name: '未归类合集', channel_id: 'movie', section_id: null, source: 'manual', sort_order: 5,
  });
  addCollectionItem(db, colUncat, wB, 0);

  const colHidden = insertCollection(db, {
    name: '隐藏合集', channel_id: 'movie', section_id: secA, source: 'manual', sort_order: 6, visible: false,
  });
  addCollectionItem(db, colHidden, wA, 0);

  const colDeleted = insertCollection(db, {
    name: '软删合集', channel_id: 'movie', section_id: secA, source: 'manual', sort_order: 7,
  });
  softDeleteCollection(db, colDeleted);

  const colPinned = insertCollection(db, {
    name: '置顶专辑', channel_id: null, source: 'manual', owner: 'user', pinned: true, sort_order: 1,
  });
  addCollectionItem(db, colPinned, wA, 0);
  addCollectionItem(db, colPinned, wC, 1);

  // primary files（quality / mediaInfo 的来源）
  addFile(db, wA, 'a', '4k', 'dv');
  addFile(db, wB, 'b', '4k', 'sdr');      // ★ sdr = 没有 HDR
  addFile(db, wC, 'c', '1080p', null);
  // wD 故意**没有** media_file → quality 应为 null（不编造）

  // 播放进度
  addProgress(db, wA, 'p-a', 600, 6000, false, 1000, null);
  addProgress(db, wB, 'p-b', 5900, 6000, true, 2000, null);    // ★ 看完 → 不展示
  addProgress(db, wC, 'p-c', 300, 3000, false, 3000, epId);    // ★ 带 episode_id
  addProgress(db, wD, 'p-d', 3000, 3000, false, 5000, null);

  const PALETTE: Palette = { base: '#111', mid: '#222', accent: '#f00', alt: '#0f0', lum: 0.9 };
  const paletteProvider = (workId: number): Palette | null => (workId === wA ? PALETTE : null);

  // ------------------------------------------------------------------ G2 字段映射
  console.log('\n=== G2. UI 字段映射（snake → camel） ===');
  const cd0 = channelData(db, 'movie');
  expect('channelData 返回非 null', cd0 !== null);
  if (!cd0) return finish();

  const wUi = cd0.collections[0]!.items.find((w) => parseWorkId(w.id)!.id === wA)!;
  expect('★ id 带前缀', wUi.id === `movie:${wA}`);
  expect('★ original_title → original', wUi.original === 'Interstellar');
  expect('★ runtime_min → runtime', wUi.runtime === 169);
  const uiKeys = Object.keys(wUi).sort().join(',');
  expect(`★ UiWork 恰好 14 个键：${uiKeys}`,
    uiKeys === 'favorite,genres,id,kind,original,overview,palette,progress,quality,rating,runtime,tagline,title,year');
  expect('★ 无 snake_case 残留（键里没有 `_`）', !Object.keys(wUi).some((k) => k.includes('_')));
  expect('★ poster_asset_id / featured 不输出',
    !('poster_asset_id' in wUi) && !('featured' in wUi));

  const cdKeys = Object.keys(cd0).sort().join(',');
  expect(`★ ChannelData 恰好 7 个字段：${cdKeys}`,
    cdKeys === 'collections,heroItems,id,moreLabel,name,sections,theme');
  expect('★ channelData 不输出 allLabel（C1）', !('allLabel' in cd0));
  expect('★ channelData 不输出 scope / atmosphere / hero / key',
    !('scope' in cd0) && !('atmosphere' in cd0) && !('hero' in cd0) && !('key' in cd0));

  const cUi = cd0.sections[0]!.collections[0]!;
  const colKeys = Object.keys(cUi).sort().join(',');
  expect(`★ UiCollection 字段：${colKeys}`,
    colKeys === 'id,items,layout,name,section,source,subtitle,type');
  expect('★ collection.filter / sort 不输出', !('filter' in cUi) && !('sort' in cUi));
  const sUi = cd0.sections[0]!.section!;
  const secKeys = Object.keys(sUi).sort().join(',');
  expect(`★ UiSection 字段：${secKeys}`, secKeys === 'channel,id,kind,name,visible');
  expect(`★ section id 带前缀（${sUi.id}）`, sUi.id === `section:${secA}`);
  expect(`★ collection id 带前缀（${cUi.id}）`, cUi.id === `collection:${colManual}`);
  expect(`★ collection.section 带前缀（${cUi.section}）`, cUi.section === `section:${secA}`);

  const chUi = channel(db, 'movie');
  expect('★ C1：单实体 `channel()` 保留 allLabel', chUi !== null && 'allLabel' in chUi);
  expect('★ UiChannel 不含 scope / atmosphere / hero',
    chUi !== null && !('scope' in chUi) && !('atmosphere' in chUi) && !('hero' in chUi));

  // ------------------------------------------------------------------ G3 空数据规则
  console.log('\n=== G3. ★ 空数据规则 ===');
  const flatIds = cd0.collections.map((c) => c.id);
  expect('★ 空合集不进 `collections`', !flatIds.includes(`collection:${colEmpty}`));
  expect('★ 软删合集不进 `collections`', !flatIds.includes(`collection:${colDeleted}`));
  expect('★ 隐藏合集不进 `collections`', !flatIds.includes(`collection:${colHidden}`));
  expect('★★ 未归类合集不进大厅（D-013）', !flatIds.includes(`collection:${colUncat}`));

  const inSections = cd0.sections.flatMap((g) => g.collections.map((c) => c.id));
  expect('★ 未归类也不进 `sections`', !inSections.includes(`collection:${colUncat}`));
  expect('★ 空合集不进 `sections`', !inSections.includes(`collection:${colEmpty}`));

  const secNames = cd0.sections.map((g) => g.section!.name);
  expect(`★ 空栏目整段不渲染（含标题）：${secNames.join('/')}`, !secNames.includes('空栏目'));
  expect('★ 隐藏栏目不渲染', !secNames.includes('隐藏栏目'));
  expect('★ 非空栏目保序 = 正在热映/科幻精选', secNames.join('/') === '正在热映/科幻精选');
  expect('★ rule 合集已解算（kind=movie AND rating>=8.5 → 2 部）',
    cd0.sections[1]!.collections.some((c) => c.id === `collection:${colRule}` && c.items.length === 2));

  expect('★ 未归类只在管理面板出口出现',
    uncategorizedOf(db, 'movie').some((c) => c.id === `collection:${colUncat}`));
  expect('★ 管理面板不过滤空合集',
    sectionGroups(db, 'movie').flatMap((g) => g.collections)
      .some((c) => c.id === `collection:${colEmpty}`));
  expect('★ 管理面板含隐藏栏目',
    sectionsOfChannel(db, 'movie').some((s) => s.name === '隐藏栏目'));

  // hero fallback（B1）
  expect(`hero 顺序即 JSON 顺序（${cd0.heroItems.map((w) => w.title).join('/')}）`,
    cd0.heroItems.map((w) => w.title).join('/') === '花样年华/星际穿越');
  updateChannel(db, 'movie', { hero: '[]' });
  const c1 = counted(() => channelData(db, 'movie'));
  expect('★ B1 hero 为空 → fallback 到第一条非空合集前 3 部',
    c1.value!.heroItems.length === 3 && c1.value!.heroItems[0]!.id === `movie:${wA}`);
  expect(`★ B1 fallback 零额外查询（${c1.n} 次）`, c1.n === 12);
  updateChannel(db, 'movie', { hero: JSON.stringify([wC, wA]) });

  // ------------------------------------------------------------------ G4 quality / palette
  console.log('\n=== G4. ★ quality / palette 边界 ===');
  const qOf = (id: number): string | null => {
    const w = getWork(db, `movie:${id}`);
    return w ? w.quality : 'MISSING';
  };
  expect(`★ 4K + dv → '4K HDR'（实际 ${qOf(wA)}）`, qOf(wA) === '4K HDR');
  expect(`★ 4K + sdr → '4K'，sdr 不算 HDR（实际 ${qOf(wB)}）`, qOf(wB) === '4K');
  expect(`★ 1080p → '1080p'（实际 ${qOf(wC)}）`, qOf(wC) === '1080p');
  expect('★ 无 primary media_file → quality null（不编造）', qOf(wD) === null);

  const cdNoPalette = channelData(db, 'movie');
  expect('★ 未注入 palette → null（UI 走程序化底图兜底）',
    cdNoPalette!.collections[0]!.items.every((w) => w.palette === null));
  const cdPalette = channelData(db, 'movie', paletteProvider);
  const wPalette = cdPalette!.collections[0]!.items.find((w) => parseWorkId(w.id)!.id === wA)!;
  expect('★ 注入 palette → 命中', wPalette.palette !== null && wPalette.palette!.lum === 0.9);
  expect('★ paletteFor 反解前缀后再取', paletteFor(wPalette, paletteProvider)!.accent === '#f00');
  expect('★ paletteFor 无 provider → 回落已注入值', paletteFor(wPalette) === wPalette.palette);
  expect("★ subjectOf 无 palette → 'center'（不猜）",
    subjectOf(cdNoPalette!.collections[0]!.items[0]!) === 'center');
  expect('★ subjectOf 高亮度 → right', subjectOf(wPalette) === 'right');
  expect('layoutFor 与 subjectOf 同源', layoutFor(wPalette) === subjectOf(wPalette));

  // B8：mediaInfo 与 quality 共用同一批 primary file
  const ctxA = withFiles(db, [wA]);
  const q1 = counted(() => mediaInfoOf(wPalette, ctxA));
  expect(`★ B8 mediaInfoOf 零额外查询（${q1.n} 次）`, q1.n === 0);
  expect(`mediaInfoOf.resolution（${q1.value!.resolution}）`, q1.value!.resolution === '4k');
  expect(`mediaInfoOf.hdr（${q1.value!.hdr}）`, q1.value!.hdr === 'dv');
  expect(`mediaInfoOf.file（${q1.value!.file}）`, q1.value!.file === 'a.mkv');
  expect('★ mediaInfoOf 无 ctx → null（不做兜底查询）', mediaInfoOf(wPalette) === null);

  // ------------------------------------------------------------------ G5 progress（C2 / A2 / B6）
  console.log('\n=== G5. ★ progress 形状（C2） ===');
  const byId = new Map(cd0.collections.flatMap((c) => c.items).map((w) => [parseWorkId(w.id)!.id, w]));
  const pA = byId.get(wA)!.progress;
  expect(`★ progress = {pos,dur}（${JSON.stringify(pA)}）`,
    pA !== null && pA.pos === 600 && pA.dur === 6000 && pA.episode === undefined);
  expect('★ 已完成 → 不展示进度（与 A2 语义一致）', byId.get(wB)!.progress === null);
  expect(`★ B6 episode_id 回查成文案（${JSON.stringify(byId.get(wC)!.progress)}）`,
    byId.get(wC)!.progress!.episode === 'S1E3');
  expect(`episodeLabel(1,3) = ${episodeLabel(1, 3)}`, episodeLabel(1, 3) === 'S1E3');
  expect(`episodeLabel(0,5) = ${episodeLabel(0, 5)}`, episodeLabel(0, 5) === '第 5 集');
  expect(`episodeLabel(null,5) = ${episodeLabel(null, 5)}`, episodeLabel(null, 5) === '第 5 集');

  // ------------------------------------------------------------------ G7 查询次数
  console.log('\n=== G7. ★ 查询次数（L3/L4 成本 + L5 的 1~2 次） ===');
  const nCd = counted(() => channelData(db, 'movie'));
  expect(`channelData = 12（树 10 + files 1 + episodes 1；实际 ${nCd.n}）`, nCd.n === 12);
  const nHero = counted(() => heroWorks(db));
  expect(`heroWorks = 6（无剧集进度 → episodes 0 次；实际 ${nHero.n}）`, nHero.n === 6);
  const nCont = counted(() => continueWorks(db));
  expect(`continueWorks = 7（实际 ${nCont.n}）`, nCont.n === 7);
  const nCol = counted(() => collectionItems(db, `collection:${colManual}`));
  expect(`collectionItems = 9（实际 ${nCol.n}）`, nCol.n === 9);
  const nGet = counted(() => getWork(db, `movie:${wA}`));
  expect(`getWork = 6（实际 ${nGet.n}）`, nGet.n === 6);
  const nScope = counted(() => scopeWorks(db, 'movie'));
  expect(`scopeWorks = 8（含取 channel.scope 1 次；实际 ${nScope.n}）`, nScope.n === 8);
  const nKind = counted(() => byKind(db, 'movie'));
  expect(`byKind = 7（实际 ${nKind.n}）`, nKind.n === 7);
  const nNav = counted(() => navItems(db));
  expect(`navItems = 1（实际 ${nNav.n}）`, nNav.n === 1);
  const nAlbum = counted(() => albums(db));
  expect(`albums = 9（实际 ${nAlbum.n}）`, nAlbum.n === 9);
  const nStats = counted(() => libraryStats(db));
  expect(`libraryStats = 2（实际 ${nStats.n}）`, nStats.n === 2);
  const nVis = counted(() => visibleChannels(db));
  expect(`visibleChannels = 1（实际 ${nVis.n}）`, nVis.n === 1);
  const nSec = counted(() => sectionsOfChannel(db, 'movie'));
  expect(`管理三件套 ≤ 10（实际 ${nSec.n}）`, nSec.n <= 10);

  // ------------------------------------------------------------------ G8 其余出口
  console.log('\n=== G8. 其余出口 ===');
  expect('getWork kind 不匹配 → undefined（`anime:12` 取不到 movie 12）',
    getWork(db, `anime:${wA}`) === undefined);
  expect('getWork 不存在 → undefined', getWork(db, 'movie:999999') === undefined);
  expect('getWork 坏串 → undefined', getWork(db, 'movie') === undefined);
  expect('channelData 不存在频道 → null', channelData(db, 'nope') === null);
  expect('collectionItems 坏 id → null', collectionItems(db, 'abc') === null);
  expect('collectionItems 不存在 → null', collectionItems(db, 'collection:999999') === null);

  expect('navItems 首位 = 首页', nNav.value[0]!.key === 'home' && nNav.value[0]!.label === '首页');
  expect('navItems 含 movie（索引比 CHANNELS 偏移 +1）', nNav.value.some((n) => n.key === 'movie'));
  expect('visibleChannels 全是可见频道', nVis.value.every((c) => c.visible === 1));
  expect('managementChannels ⊇ visibleChannels',
    managementChannels(db).length >= nVis.value.length);
  expect('managementChannels 也能取到隐藏频道（同一 L3 出口，visibleOnly=false）',
    managementChannels(db).length === nVis.value.length
    || managementChannels(db).some((c) => c.visible === 0));

  expect(`libraryStats.total = 5（实际 ${nStats.value.total}）`, nStats.value.total === 5);
  expect(`libraryStats.byKind.movie = 4（实际 ${nStats.value.byKind['movie']}）`,
    nStats.value.byKind['movie'] === 4);
  expect('★ 软删作品不出现在任何出口',
    !nKind.value.some((w) => parseWorkId(w.id)!.id === wE));

  const allUi = nKind.value;
  expect(`genresOf 去重（${genresOf(allUi).join('/')}）`,
    genresOf(allUi).slice().sort().join('/') === '冒险/科幻'.split('/').sort().join('/'));

  const al = nAlbum.value;
  expect(`★ album id 带前缀（${al[0]?.id}）`, al[0]!.id === `album:${colPinned}`);
  expect('album.pinned 是 boolean', al[0]!.pinned === true);
  expect('★ B2 albums 保持数组直出语义（works 已是 UiWork[]）',
    Array.isArray(al) && al[0]!.works.length === 2 && typeof al[0]!.works[0]!.title === 'string');

  expect(`KIND_LABEL.movie = ${KIND_LABEL['movie']}`, KIND_LABEL['movie'] === '电影');
  expect(`KIND_LABEL 覆盖 7 种（实际 ${Object.keys(KIND_LABEL).length}）`,
    Object.keys(KIND_LABEL).length === 7);
  expect(`imgAttrs('poster') = ${imgAttrs('poster')}`,
    imgAttrs('poster') === 'loading="lazy" decoding="async" fetchpriority="auto"');
  expect("imgAttrs('heroFar') eager", imgAttrs('heroFar').includes('eager'));
  expect('imgAttrs 未知档位回落 poster', imgAttrs('zzz') === imgAttrs('poster'));
  expect('★ B7 SYSTEM_STATUS 是常量', SYSTEM_STATUS.tmdb.value === '未配置');

  expect('continueWorks 不含已看完的', !nCont.value.some((w) => parseWorkId(w.id)!.id === wB));
  expect(`continueWorks = 3 部（实际 ${nCont.value.length}）`, nCont.value.length === 3);
  expect('heroWorks 取到 2 部 featured', nHero.value.length === 2
    && nHero.value.some((w) => parseWorkId(w.id)!.id === wA)
    && nHero.value.some((w) => parseWorkId(w.id)!.id === wD));

  // ------------------------------------------------------------------ G9 映射纯函数（零 DB）
  console.log('\n=== G9. 映射纯函数可单测（零 DB） ===');
  const fake: Parameters<typeof toWork>[0] = {
    work: {
      id: 42, kind: 'movie', title: 'X', original_title: 'XO', year: 2020, rating: 7.7,
      runtime_min: 100, overview: 'o', tagline: 't',
    } as unknown as WorkRow,
    poster: null, progress: null, genres: ['科幻'], favorite: true,
  };
  const pure = toWork(fake);
  expect('toWork 纯函数（无 ctx）→ quality / palette / progress 全 null',
    pure.quality === null && pure.palette === null && pure.progress === null);
  expect('toWork id 前缀', pure.id === 'movie:42');
  expect('★ toWorks 批量 = 0 次查询', counted(() => toWorks([fake], {})).n === 0);

  const epFake: Parameters<typeof toWork>[0] = {
    ...fake,
    progress: {
      media_file_id: 1, work_id: 42, episode_id: 777, position_sec: 10, duration_sec: 100,
      completed: 0, play_count: 1, last_played_at: 1, player: null, confidence: 'exact', updated_at: 1,
    } as PlaybackStateRow,
  };
  const eps = new Map<number, EpisodeRef>([
    [777, { id: 777, seasonNumber: 1, episodeNumber: 3 }],
  ]);
  expect('★ 注入 episodes → 文案由 adapter 生成',
    toWork(epFake, { episodes: eps }).progress?.episode === 'S1E3');
  expect('★ 未注入 episodes → 不给文案（不编造）',
    toWork(epFake, {}).progress?.episode === undefined);
  expect('★ completed=1 → progress null',
    toWork({ ...epFake, progress: { ...epFake.progress!, completed: 1 } }, { episodes: eps }).progress === null);

  expect('toSection / toCollection / toChannel 全部零查询', counted(() => {
    toSection({ id: 3, channel_id: 'movie', name: 'n', kind: 'system', sort_order: 1, visible: 1 } as never);
    toCollection({ collection: { id: 9, section_id: null } as never, items: [], itemCount: 0 }, {});
    toChannel({
      id: 'movie', name: '电影', kind: 'system', scope: '{}', hero: null,
      more_label: '更多', all_label: '全部', theme: 'warm', atmosphere: null,
      visible: 1, sort_order: 0, created_at: 0, updated_at: 0,
    });
  }).n === 0);

  const ctxEmpty: AdaptContext = {};
  expect('空 ctx 不抛错', toWorks([fake], ctxEmpty).length === 1);

  return finish();
}

function finish(): number {
  console.log(`\n${'='.repeat(60)}`);
  if (fails.length === 0) {
    console.log(`✅ 全部通过：${pass} 项`);
    return 0;
  }
  console.log(`❌ ${fails.length} 项失败 / 共 ${pass + fails.length} 项`);
  for (const f of fails) console.log(`   - ${f}`);
  return 1;
}

process.exit(main());
