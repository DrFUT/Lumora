#!/usr/bin/env node
/**
 * MyCinema · Repository 层验收脚本（P9 Step 2）
 *
 * 覆盖：CRUD / 事务（提交与回滚、嵌套）/ 基础查询 / 默认 system channel seed /
 *       外键与约束 / ★ 图片资源与视频文件不混用。
 *
 * 运行（零依赖）：
 *   node --experimental-strip-types --experimental-sqlite tools/repo_check.ts
 *
 * 退出码 0 = 全通过。
 */

import { openDb, schemaVersion, tx, countOf, now } from '../repository/db.ts';
import type { Db } from '../repository/db.ts';
import {
  seedSystemChannels,
  insertChannel,
  getChannel,
  listVisibleChannels,
  renameChannel,
  deleteChannel,
  reorderChannels,
  setChannelVisible,
  SystemChannelError,
  SystemChannelRenameError,
} from '../repository/channel.ts';
import {
  insertWork, getWork, updateWork, softDeleteWork, restoreWork,
  listWorks, listFeaturedWorks, searchWorks,
} from '../repository/work.ts';
import {
  insertAsset, findAssetBySource, changeRefCount, linkWorkAsset,
  setPrimaryWorkAsset, listWorkAssets,
} from '../repository/asset.ts';
import { upsertArtwork, getArtwork, markArtworkReady } from '../repository/artwork.ts';
import {
  insertMediaFile, listFilesByWork, setPrimaryFile, findFileByPath,
  markMissing, listMissingFiles, applyProbeResult,
} from '../repository/media_file.ts';
import {
  insertCollection, listCollectionsByChannel, setCollectionItems,
  countCollectionItems, markGenerated, updateCollection, getCollection,
} from '../repository/collection.ts';
import {
  insertSection, getSection, listSectionsByChannel, listVisibleSectionsByChannel,
  listCollectionsBySection, listUncategorizedCollections,
  renameSection, setSectionVisible, deleteSection,
  SystemSectionError, SystemSectionRenameError,
} from '../repository/section.ts';
import {
  upsertState, getState, recordPlaySession, listContinueWatching, listHistory,
} from '../repository/playback.ts';
import { insertSource, insertLibrary, listLibraries, listEnabledSources } from '../repository/library.ts';

let pass = 0;
const fails: string[] = [];

function ok(msg: string): void {
  pass += 1;
  console.log(`  [PASS] ${msg}`);
}
function fail(msg: string): void {
  fails.push(msg);
  console.log(`  [FAIL] ${msg}`);
}
function expect(label: string, cond: boolean): void {
  cond ? ok(label) : fail(label);
}
function expectThrows(label: string, fn: () => unknown, name?: string): void {
  try {
    fn();
    fail(`${label} —— 竟然没抛错（应抛 ${name ?? '异常'}）`);
  } catch (e) {
    const actual = (e as Error).name;
    if (name && actual !== name) fail(`${label} —— 抛的是 ${actual}，期望 ${name}`);
    else ok(`${label} —— 抛 ${actual}（正确）`);
  }
}

/**
 * node:sqlite 的约束违反抛的是普通 Error（不是 SqliteError），
 * 所以按 message 里的关键字判定，确认真的撞到了对应约束。
 */
function expectSqlError(label: string, fn: () => unknown, keyword: string): void {
  try {
    fn();
    fail(`${label} —— 竟然没抛错（应违反 ${keyword}）`);
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.includes(keyword)) ok(`${label} —— 违反 ${keyword}（正确）`);
    else fail(`${label} —— 抛的却是：${msg}`);
  }
}

function main(): number {
  console.log('== 1. 连接与迁移 ==');
  const db: Db = openDb();
  // ★ 2026-09-27：0007_section.sql 落地（P9 Step 4 · M0）后为 7
  expect('内存库打开即应用迁移，schema_version = 7', schemaVersion(db) === 7);
  expect('迁移后还没有频道数据（seed 不在迁移里）', countOf(db, 'channel') === 0);
  expect('foreign_keys 已开启', (db.prepare('PRAGMA foreign_keys').get() as unknown as { foreign_keys: number }).foreign_keys === 1);

  console.log('\n== 2. 默认 system channel seed ==');
  const seeded = seedSystemChannels(db);
  expect('seed 写入 6 个默认频道', seeded === 6);
  expect('再次 seed 幂等（返回 0）', seedSystemChannels(db) === 0);
  const nav = listVisibleChannels(db).map((c) => c.id);
  expect(
    `导航顺序 = movie/series/documentary/anime/variety/other（实际 ${nav.join('/')}）`,
    nav.join('/') === 'movie/series/documentary/anime/variety/other',
  );
  expect('全部 kind = system', listVisibleChannels(db).every((c) => c.kind === 'system'));

  console.log('\n== 3. channel CRUD 与保护 ==');
  insertChannel(db, { id: 'nolan', name: '诺兰作品集' });
  expect('新增 custom 频道后可见频道 = 7', listVisibleChannels(db).length === 7);
  expect('custom 频道 kind = custom', getChannel(db, 'nolan')?.kind === 'custom');
  expect('重命名 custom 成功', renameChannel(db, 'nolan', '诺兰宇宙'));
  expect('重命名生效', getChannel(db, 'nolan')?.name === '诺兰宇宙');
  expectThrows('重命名 system 频道', () => renameChannel(db, 'movie', '影片'), 'SystemChannelRenameError');
  expectThrows('删除 system 频道', () => deleteChannel(db, 'movie'), 'SystemChannelError');
  expect('system 频道仍在', getChannel(db, 'movie') !== null);
  expect('隐藏 system 频道允许', setChannelVisible(db, 'variety', false));
  expect('隐藏后可见 = 6', listVisibleChannels(db).length === 6);
  setChannelVisible(db, 'variety', true);
  reorderChannels(db, ['anime', 'movie', 'series', 'documentary', 'variety', 'other', 'nolan']);
  expect('拖动排序生效（anime 排首位）', listVisibleChannels(db)[0]?.id === 'anime');
  reorderChannels(db, ['movie', 'series', 'documentary', 'anime', 'variety', 'other', 'nolan']);
  expect('删除 custom 频道成功', deleteChannel(db, 'nolan'));
  expect('删除后回到 6 个', listVisibleChannels(db).length === 6);

  console.log('\n== 4. work CRUD ==');
  const workId = insertWork(db, {
    kind: 'movie', title: '星际穿越', original_title: 'Interstellar',
    year: 2014, rating: 9.4, runtime_min: 169, keywords: 'bxcy 星际穿越',
  });
  expect('插入作品', workId > 0);
  expect('读回标题', getWork(db, workId)?.title === '星际穿越');
  expect('更新评分', updateWork(db, workId, { rating: 9.5 }));
  expect('更新生效', getWork(db, workId)?.rating === 9.5);
  expect('软删除', softDeleteWork(db, workId));
  expect('软删后默认列表不含它', listWorks(db, { kind: 'movie' }).every((w) => w.id !== workId));
  expect('恢复', restoreWork(db, workId));
  expect('恢复后回到列表', listWorks(db, { kind: 'movie' }).some((w) => w.id === workId));

  const animeId = insertWork(db, { kind: 'anime', title: '千年女优', year: 2001, featured: true, featured_order: 1 });
  expect('按类型筛选动漫 = 1 部', listWorks(db, { kind: 'anime' }).length === 1);
  expect('Hero 候选含 featured 作品', listFeaturedWorks(db).some((w) => w.id === animeId));
  expect('FTS5 整词命中', searchWorks(db, '星际穿越').length === 1);
  expect('FTS5 拼音首字母命中（keywords 列）', searchWorks(db, 'bxcy').length === 1);

  console.log('\n== 5. asset：图片资源 + 去重 + 主图切换 ==');
  const posterA = insertAsset(db, { kind: 'poster', origin: 'tmdb', source_hash: 'h-a', dominant_color: '#2b1a0c' });
  const posterB = insertAsset(db, { kind: 'poster', origin: 'tmdb', source_hash: 'h-b' });
  expect('去重查找命中', findAssetBySource(db, 'tmdb', 'h-a')?.id === posterA);
  expect('找不到时返回 null', findAssetBySource(db, 'tmdb', 'nope') === null);
  expectSqlError('同一张图重复登记', () =>
    insertAsset(db, { kind: 'poster', origin: 'tmdb', source_hash: 'h-a' }), 'UNIQUE');
  expect('ref_count +1', changeRefCount(db, posterA, 1));
  expect('ref_count 可为负但不会低于 0', changeRefCount(db, posterA, -99) && getAssetRef(db, posterA) === 0);

  linkWorkAsset(db, { work_id: workId, asset_id: posterA, role: 'poster', is_primary: true });
  linkWorkAsset(db, { work_id: workId, asset_id: posterB, role: 'poster' });
  expect('同角色可挂多张图（ADR-0001）', listWorkAssets(db, workId, 'poster').length === 2);
  setPrimaryWorkAsset(db, workId, posterB, 'poster');
  expect('切换主图后 work.poster_asset_id 同步', getWork(db, workId)?.poster_asset_id === posterB);
  const wa = listWorkAssets(db, workId, 'poster');
  expect('只有一张 is_primary', wa.filter((r) => r.is_primary === 1).length === 1);
  expect('主图是 posterB', wa.find((r) => r.is_primary === 1)?.asset_id === posterB);
  expect('旧图仍在（换海报不丢旧图）', wa.some((r) => r.asset_id === posterA));

  console.log('\n== 6. artwork：变体默认 virtual ==');
  const artId = upsertArtwork(db, { asset_id: posterA, tier: 'poster', width: 400, height: 600 });
  expect('变体默认 virtual', getArtwork(db, posterA, 'poster', 400, 600)?.status === 'virtual');
  expect('同变体重复 upsert 不新增行', upsertArtwork(db, { asset_id: posterA, tier: 'poster', width: 400, height: 600 }) === artId);
  expect('标记落盘', markArtworkReady(db, artId, 'cache/p1.jpg', 12345));
  expect('落盘后 status = ready', getArtwork(db, posterA, 'poster', 400, 600)?.status === 'ready');

  console.log('\n== 7. media_file：★ 视频文件（不是图片） ==');
  const libSourceId = insertSource(db, { kind: 'local', name: '本地磁盘' });
  const libId = insertLibrary(db, { source_id: libSourceId, name: '电影 4K', root_path: 'D:/Movies', content_kind: 'movie' });
  expect('数据源 / 媒体库写入', libId > 0 && listLibraries(db, libSourceId).length === 1);
  expect('启用的数据源可见', listEnabledSources(db).length === 1);

  const f4k = insertMediaFile(db, {
    library_id: libId, rel_path: 'Interstellar.2014.2160p.mkv', file_name: 'Interstellar.2014.2160p.mkv',
    work_id: workId, version_label: '4K HDR', container: 'mkv', size_bytes: 60_000_000_000,
  });
  const f1080 = insertMediaFile(db, {
    library_id: libId, rel_path: 'Interstellar.2014.1080p.mkv', file_name: 'Interstellar.2014.1080p.mkv',
    work_id: workId, version_label: '1080p', container: 'mkv',
  });
  expect('一部作品两个版本', listFilesByWork(db, workId).length === 2);
  setPrimaryFile(db, workId, f1080);
  expect('默认版本切换', listFilesByWork(db, workId).find((f) => f.is_primary === 1)?.id === f1080);
  expect('按路径查找（增量扫描用）', findFileByPath(db, libId, 'Interstellar.2014.2160p.mkv')?.id === f4k);
  expect('ffprobe 结果落库', applyProbeResult(db, f4k, { duration_sec: 10140, video_codec: 'hevc', width: 3840, height: 2160 }));
  expect('探测状态 = ok', listFilesByWork(db, workId).find((f) => f.id === f4k)?.probe_status === 'ok');
  expect('标记缺失', markMissing(db, f1080));
  expect('缺失列表命中', listMissingFiles(db).length === 1);
  expectSqlError('外键：不存在的 work_id', () =>
    insertMediaFile(db, { rel_path: 'x.mkv', file_name: 'x.mkv', work_id: 999999 }), 'FOREIGN KEY');

  console.log('\n== 8. playback：状态 + 事件流，绑定 media_file ==');
  upsertState(db, { media_file_id: f4k, work_id: workId, position_sec: 1200, duration_sec: 10140, player: 'potplayer' });
  upsertState(db, { media_file_id: f4k, work_id: workId, position_sec: 2400, duration_sec: 10140 });
  expect('upsert 不产生第二行', getState(db, f4k)?.position_sec === 2400);
  expect('状态绑定到视频文件（PK = media_file_id）', getState(db, f4k) !== null);
  recordPlaySession(
    db,
    { media_file_id: f1080, work_id: workId, position_sec: 600, duration_sec: 10140 },
    { media_file_id: f1080, work_id: workId, started_at: now() - 600, position_from: 0, position_to: 600 },
  );
  expect('播放会话写入进度 + 历史', getState(db, f1080) !== null && listHistory(db, { workId }).length === 1);
  expect('play_count = 1', getState(db, f1080)?.play_count === 1);
  expect('继续观看列表 = 2 条未看完', listContinueWatching(db).length === 2);
  expect('★ 4K 与 1080p 各有各的进度，不继承（ADR-0004）',
    getState(db, f4k)?.position_sec === 2400 && getState(db, f1080)?.position_sec === 600);

  console.log('\n== 9. collection：type 与 source 分离 ==');
  const cTop = insertCollection(db, {
    name: '高分电影', type: 'theme', source: 'rule', channel_id: 'movie',
    layout: 'rail', filter: JSON.stringify({ all: [{ f: 'rating', op: '>=', v: 8.5 }] }),
  });
  const cFav = insertCollection(db, {
    name: '我的收藏', type: 'list', source: 'manual', channel_id: 'movie', owner: 'user',
  });
  expect('rule 型合集不物化成员', countCollectionItems(db, cTop) === 0);
  setCollectionItems(db, cFav, [workId, animeId]);
  expect('manual 型物化 2 个成员', countCollectionItems(db, cFav) === 2);
  setCollectionItems(db, cFav, [animeId]);
  expect('整体替换成员后只剩 1 个', countCollectionItems(db, cFav) === 1);
  expect('频道大厅取该频道合集 = 2', listCollectionsByChannel(db, 'movie').length === 2);
  expect('标记最近解出', markGenerated(db, cTop, 42));
  expect('type 与 source 是两个字段（theme + rule）',
    listCollectionsByChannel(db, 'movie').some((c) => c.type === 'theme' && c.source === 'rule'));

  console.log('\n== 10. section：栏目归属与 system 保护（0007 · P9 Step 4） ==');
  const sA = insertSection(db, { channel_id: 'movie', name: '精选', kind: 'system', sort_order: 1 });
  const sB = insertSection(db, { channel_id: 'movie', name: '自定义段', sort_order: 2 });
  expect('栏目按 sort_order 返回且归属频道正确',
    listSectionsByChannel(db, 'movie').map((s) => s.id).join() === `${sA},${sB}`
      && getSection(db, sA)?.channel_id === 'movie');

  expect('隐藏栏目后可见列表只剩 1 个', (() => {
    setSectionVisible(db, sB, false);
    return listVisibleSectionsByChannel(db, 'movie').length === 1;
  })());
  setSectionVisible(db, sB, true);
  expect('重新显示后可见列表恢复 2 个', listVisibleSectionsByChannel(db, 'movie').length === 2);

  updateCollection(db, cFav, { section_id: sB });
  expect('合集挂到栏目下', getCollection(db, cFav)?.section_id === sB);
  expect('按栏目取到该合集', listCollectionsBySection(db, sB).some((c) => c.id === cFav));
  updateCollection(db, cFav, { section_id: null });
  expect('摘下后进入未归类区（管理页可见）',
    listUncategorizedCollections(db, 'movie', true).some((c) => c.id === cFav));

  updateCollection(db, cFav, { section_id: sB });
  expect('custom 栏目可重命名',
    renameSection(db, sB, '改过名') && getSection(db, sB)?.name === '改过名');
  expect('删除 custom 栏目成功', deleteSection(db, sB));
  const cAfter = getCollection(db, cFav);
  expect('★★ 删栏目不删合集 —— 合集仍然存在', cAfter !== null);
  expect('★★ 该合集落回未归类区（section_id 变 NULL，不是级联删除）',
    cAfter?.section_id === null);

  expectThrows('system 栏目不可删除', () => deleteSection(db, sA), 'SystemSectionError');
  expectThrows('system 栏目不可重命名', () => renameSection(db, sA, '改名'), 'SystemSectionRenameError');

  const idxNames = (db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%section%'`)
    .all() as unknown as { name: string }[]).map((r) => r.name);
  expect('两个 section 相关索引已建立',
    idxNames.includes('idx_section_channel') && idxNames.includes('idx_collection_section'));

  console.log('\n== 11. 事务 ==');
  const before = countOf(db, 'work');
  expectThrows('事务中抛错', () =>
    tx(db, () => {
      insertWork(db, { kind: 'movie', title: '回滚测试' });
      throw new Error('boom');
    }), 'Error');
  expect('回滚后没有留下半成品', countOf(db, 'work') === before);

  const committed = tx(db, () => {
    const id = insertWork(db, { kind: 'movie', title: '提交测试' });
    return id;
  });
  expect('事务提交生效', getWork(db, committed)?.title === '提交测试');

  const nested = tx(db, () => tx(db, () => insertWork(db, { kind: 'movie', title: '嵌套事务' })));
  expect('嵌套事务不报错且生效', getWork(db, nested)?.title === '嵌套事务');

  console.log('\n' + '='.repeat(60));
  console.log(`PASS ${pass} / FAIL ${fails.length}`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  console.log('='.repeat(60));
  return fails.length > 0 ? 1 : 0;
}

function getAssetRef(db: Db, id: number): number {
  const row = db.prepare('SELECT ref_count AS n FROM asset WHERE id = ?').get(id) as unknown as { n: number };
  return row.n;
}

process.exit(main());
