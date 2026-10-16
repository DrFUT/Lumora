#!/usr/bin/env node
/**
 * MyCinema · 规则解算层（P9 Step 4 · L4）验收脚本
 *
 * 覆盖：compileRule 纯函数 / ★ SQL 注入反例 / legacy→canonical / UNION ALL 批量（1 次查询 + 保序）/
 *       ★ 与 L3 对接（总次数仍 10）/ quality resolver（含 `'sdr'` 不是 HDR）/ A1 阈值 8.5。
 *
 * 运行（零依赖）：
 *   node --experimental-strip-types --experimental-sqlite tools/rule_resolver_check.ts
 *
 * 退出码 0 = 全通过。
 */

import { openDb, schemaVersion, now } from '../repository/db.ts';
import type { Db } from '../repository/db.ts';
import { seedSystemChannels } from '../repository/channel.ts';
import { insertWork, updateWork, softDeleteWork } from '../repository/work.ts';
import type { WorkInput } from '../repository/work.ts';
import {
  insertCollection, addCollectionItem,
} from '../repository/collection.ts';
import { insertSection } from '../repository/section.ts';
import { insertAsset } from '../repository/asset.ts';
import { upsertArtwork } from '../repository/artwork.ts';
import { insertMediaFile } from '../repository/media_file.ts';
import { upsertState } from '../repository/playback.ts';
import type { CollectionRow, WorkRow } from '../repository/types.ts';
import { loadChannelTree, loadWorksByPredicate } from '../service/aggregation.ts';
import {
  compileRule, compilePredicate, compileScope, compileQualityFilter,
  legacyToCanonical, parseCollectionFilter, resolveRuleItems, makeRuleResolver,
  resolveQuality, qualityOf,
  UnknownFilterFieldError, UnknownFilterOpError, InvalidFilterError,
} from '../service/rule_resolver.ts';
import type { CanonicalFilter } from '../service/rule_resolver.ts';

let pass = 0;
const fails: string[] = [];

function ok(msg: string): void { pass += 1; console.log(`  [PASS] ${msg}`); }
function fail(msg: string): void { fails.push(msg); console.log(`  [FAIL] ${msg}`); }
function expect(label: string, cond: boolean): void { cond ? ok(label) : fail(label); }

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
  const hit = db.prepare('SELECT id FROM metadata WHERE kind = ? AND slug = ?').get(kind, slug) as unknown as { id: number } | undefined;
  if (hit) return hit.id;
  const r = db.prepare('INSERT INTO metadata (kind, slug, label, created_at) VALUES (?,?,?,?)').run(kind, slug, label, now());
  return Number(r.lastInsertRowid);
}
function addMeta(db: Db, workId: number, kind: string, slug: string, label: string): void {
  db.prepare('INSERT INTO work_metadata (work_id, metadata_id) VALUES (?,?)')
    .run(workId, ensureMetadata(db, kind, slug, label));
}
let favId = 0;
function markFavorite(db: Db, workId: number): void {
  if (favId === 0) {
    const r = db.prepare('INSERT INTO user_list (kind, name, sort_order, created_at, updated_at) VALUES (?,?,?,?,?)')
      .run('favorite', '收藏', 0, now(), now());
    favId = Number(r.lastInsertRowid);
  }
  db.prepare('INSERT INTO user_list_item (user_list_id, work_id, added_at) VALUES (?,?,?)').run(favId, workId, now());
}
/** ★ 用 user_list(kind='watching') 造一个"在看"分类 —— 用来验证 A2 的语义分离 */
let watchingId = 0;
function markWatching(db: Db, workId: number): void {
  if (watchingId === 0) {
    const r = db.prepare('INSERT INTO user_list (kind, name, sort_order, created_at, updated_at) VALUES (?,?,?,?,?)')
      .run('watching', '在看', 0, now(), now());
    watchingId = Number(r.lastInsertRowid);
  }
  db.prepare('INSERT INTO user_list_item (user_list_id, work_id, added_at) VALUES (?,?,?)').run(watchingId, workId, now());
}
function addProgress(db: Db, workId: number, name: string, completed = false, pos = 600): void {
  const f = insertMediaFile(db, { rel_path: `m/${name}.mkv`, file_name: `${name}.mkv`, work_id: workId, is_primary: true });
  upsertState(db, {
    media_file_id: f, work_id: workId, position_sec: pos, duration_sec: 6000,
    completed, last_played_at: now(),
  });
}
function addFile(db: Db, workId: number, name: string, resolutionClass: string | null, hdrType: string | null, primary = true): void {
  const id = insertMediaFile(db, {
    rel_path: `m/${name}.mkv`, file_name: `${name}.mkv`, work_id: workId, is_primary: primary,
  });
  db.prepare('UPDATE media_file SET resolution_class = ?, hdr_type = ? WHERE id = ?')
    .run(resolutionClass, hdrType, id);
}
function mkRule(db: Db, name: string, filter: unknown, channelId: string | null = 'movie', sectionId: number | null = null): number {
  return insertCollection(db, {
    name, channel_id: channelId, section_id: sectionId, source: 'rule',
    filter: typeof filter === 'string' ? filter : JSON.stringify(filter),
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
  const w1 = mkWork(db, '星际穿越', { year: 2014, rating: 9.3 });          // 4K HDR
  const w2 = mkWork(db, '沙丘', { year: 2021, rating: 8.0 });              // 4K 无 HDR(sdr)
  const w3 = mkWork(db, '花样年华', { year: 2000, rating: 8.6 });          // 1080p
  const w4 = mkWork(db, '银翼杀手', { year: 1982, rating: 8.2 });          // 1080p
  const w5 = mkWork(db, '某动画', { year: 2015, rating: 8.8 }, 'anime');   // 720p
  const w6 = mkWork(db, '无评分片', { year: 2019, rating: null });         // rating NULL
  const w7 = mkWork(db, '软删片', { year: 2018, rating: 9.9 });

  addMeta(db, w1, 'genre', 'sci-fi', '科幻');
  addMeta(db, w2, 'genre', 'sci-fi', '科幻');
  addMeta(db, w5, 'genre', 'sci-fi', '科幻');
  addMeta(db, w3, 'genre', 'romance', '爱情');
  addMeta(db, w1, 'country', 'us', '美国');
  markFavorite(db, w1);
  markFavorite(db, w3);
  addProgress(db, w1, 'p1');                    // 未看完 → progress = true
  addProgress(db, w2, 'p2', true);              // 看完 → progress = false
  markWatching(db, w3);                         // ★ 只在 watching 列表，没有进度

  addFile(db, w1, 'f1', '4k', 'dv');
  addFile(db, w2, 'f2', '4k', 'sdr');           // ★ sdr = 没有 HDR
  addFile(db, w3, 'f3', '1080p', null);
  addFile(db, w4, 'f4', '1080p', 'hdr10');
  addFile(db, w5, 'f5', '720p', null);
  addFile(db, w6, 'f6', 'other', null);
  softDeleteWork(db, w7);

  // ★ 给一部作品挂上主图变体 —— 否则 L3 的 poster 批量查询会被跳过（那时计数是 9 不是 10）
  const posterAsset = insertAsset(db, { kind: 'poster', origin: 'generated', width: 400, height: 600 });
  upsertArtwork(db, { asset_id: posterAsset, tier: 'poster', width: 400, height: 600, status: 'ready' });
  updateWork(db, w1, { poster_asset_id: posterAsset });

  // ------------------------------------------------------------- G1 编译纯函数
  console.log('\n=== G1. compileRule 纯函数 ===');
  const r1 = compileRule({ all: [{ f: 'kind', op: 'eq', v: 'movie' }], any: [], sort: [] });
  expect('kind eq → 参数化', r1.where.sql === 'w.kind = ?' && r1.where.params[0] === 'movie');

  const r2 = compileRule({ all: [{ f: 'rating', op: 'gte', v: 8.5 }], any: [], sort: [] });
  expect('★ A1 阈值 8.5 由数据传入（不在代码里）',
    r2.where.sql === 'w.rating >= ?' && r2.where.params[0] === 8.5);

  expect('year lte', compileRule({ all: [{ f: 'year', op: 'lte', v: 2000 }], any: [], sort: [] }).where.sql === 'w.year <= ?');
  expect('neq', compileRule({ all: [{ f: 'kind', op: 'neq', v: 'anime' }], any: [], sort: [] }).where.sql === 'w.kind != ?');

  const rIn = compileRule({ all: [{ f: 'kind', op: 'in', v: ['movie', 'anime'] }], any: [], sort: [] });
  expect(`in 多值 → 占位符展开（${rIn.where.sql}）`,
    rIn.where.sql === 'w.kind IN (?, ?)' && rIn.where.params.length === 2);
  expect('★ in [] → 恒 false',
    compileRule({ all: [{ f: 'kind', op: 'in', v: [] }], any: [], sort: [] }).where.sql === '1 = 0');

  const rGenre = compileRule({ all: [], any: [{ f: 'genres', op: 'has_any', v: ['科幻'] }], sort: [] });
  expect('genres has_any → EXISTS（A3 按 label）',
    rGenre.where.sql.includes('m.kind = ?') && rGenre.where.params[0] === 'genre'
    && rGenre.where.params[1] === '科幻');
  expect('★ has_any [] → 忽略该条件',
    compileRule({ all: [], any: [{ f: 'genres', op: 'has_any', v: [] }], sort: [] }).where.sql === '1 = 1');

  const rFav = compileRule({ all: [{ f: 'favorite', op: 'eq', v: true }], any: [], sort: [] });
  expect('favorite=true → EXISTS(user_list)', rFav.where.sql.startsWith('EXISTS') && rFav.where.sql.includes("ul.kind = 'favorite'"));
  expect('favorite=false → NOT EXISTS',
    compileRule({ all: [{ f: 'favorite', op: 'eq', v: false }], any: [], sort: [] }).where.sql.startsWith('NOT EXISTS'));

  const rProg = compileRule({ all: [{ f: 'progress', op: 'eq', v: true }], any: [], sort: [] });
  expect('★ A2 progress → EXISTS(playback_state)',
    rProg.where.sql.includes('playback_state') && rProg.where.sql.includes('ps.completed = 0'));
  expect('★★ A2 progress 绝不引用 user_list watching',
    !rProg.where.sql.includes('user_list'));

  const rQ1 = compileRule({ all: [{ f: 'quality', op: 'eq', v: '4K HDR' }], any: [], sort: [] });
  expect(`quality '4K HDR' → 4k + HDR 命中: ${rQ1.where.sql.includes('hdr_type IS NOT NULL')}`,
    rQ1.where.params[0] === '4k' && rQ1.where.sql.includes('hdr_type IS NOT NULL'));
  const rQ2 = compileRule({ all: [{ f: 'quality', op: 'eq', v: '4K' }], any: [], sort: [] });
  expect("quality '4K' → 4k + 非 HDR",
    rQ2.where.params[0] === '4k' && rQ2.where.sql.includes("hdr_type = 'sdr'"));
  const rQ3 = compileRule({ all: [{ f: 'quality', op: 'eq', v: '1080p' }], any: [], sort: [] });
  expect("★ quality '1080p' → 1080p + 非 HDR（与生成器严格互逆）",
    rQ3.where.params[0] === '1080p' && rQ3.where.sql.includes("hdr_type = 'sdr'"));

  expect('多级 sort',
    compileRule({ all: [], any: [], sort: [{ f: 'rating', dir: 'desc' }, { f: 'year', dir: 'asc' }] })
      .orderBy === 'w.rating DESC, w.year ASC');
  expect('sort 空 → w.id（稳定输出，非业务规则）',
    compileRule({ all: [], any: [], sort: [] }).orderBy === 'w.id');

  // ★ A8
  const rMix = compileRule({
    all: [{ f: 'kind', op: 'eq', v: 'movie' }, { f: 'rating', op: 'gte', v: 8 }],
    any: [{ f: 'genres', op: 'has_any', v: ['科幻'] }, { f: 'genres', op: 'has_any', v: ['爱情'] }],
    sort: [],
  });
  expect('★★ A8 all 内 AND / any 内 OR / 组间 AND',
    rMix.where.sql.startsWith('(w.kind = ? AND w.rating >= ?) AND (')
    && rMix.where.sql.includes(' OR '));
  expect('★★ A8 空数组：all=[] 且 any=[] → 1 = 1',
    compileRule({ all: [], any: [], sort: [] }).where.sql === '1 = 1');
  expect('★ A8 只有 any → 不加 all 组',
    compileRule({ all: [], any: [{ f: 'genres', op: 'has_any', v: ['科幻'] }], sort: [] })
      .where.sql.startsWith('EXISTS'));

  // ------------------------------------------------------- G2 注入与非法输入
  console.log('\n=== G2. SQL 注入反例与非法输入 ===');
  expectThrows('未知字段 → UnknownFilterFieldError',
    () => compileRule({ all: [{ f: 'nope', op: 'eq', v: 1 }], any: [], sort: [] }), 'UnknownFilterFieldError');
  expectThrows('★ 字段名注入串 → 被拒（不进 SQL）',
    () => compileRule({ all: [{ f: "kind', (SELECT 1)) --", op: 'eq', v: 1 }], any: [], sort: [] }),
    'UnknownFilterFieldError');
  expectThrows('people（走 person/credit，不支持）→ UnknownFilterFieldError',
    () => compileRule({ all: [{ f: 'people', op: 'has_any', v: ['诺兰'] }], any: [], sort: [] }),
    'UnknownFilterFieldError');
  expectThrows('列字段用 has_any → UnknownFilterOpError',
    () => compileRule({ all: [{ f: 'kind', op: 'has_any', v: ['movie'] }], any: [], sort: [] }),
    'UnknownFilterOpError');
  expectThrows('favorite 传非布尔 → InvalidFilterError',
    () => compileRule({ all: [{ f: 'favorite', op: 'eq', v: 'yes' }], any: [], sort: [] }),
    'InvalidFilterError');
  expectThrows('quality 传非字符串 → InvalidFilterError',
    () => compileRule({ all: [{ f: 'quality', op: 'eq', v: 4 }], any: [], sort: [] }),
    'InvalidFilterError');
  expectThrows("quality 无法解析（'XYZ'）→ InvalidFilterError",
    () => compileQualityFilter('XYZ'), 'InvalidFilterError');
  expectThrows('未知排序字段 → UnknownFilterFieldError',
    () => compileRule({ all: [], any: [], sort: [{ f: 'overview', dir: 'asc' }] }),
    'UnknownFilterFieldError');
  expectThrows('排序方向非法 → InvalidFilterError',
    () => compileRule({ all: [], any: [], sort: [{ f: 'rating', dir: 'up' as 'asc' }] }),
    'InvalidFilterError');
  expectThrows('★ 坏 JSON → InvalidFilterError（不静默跳过）',
    () => compileScope('{坏 JSON'), 'SyntaxError');
  expectThrows('★ rule 型合集无 filter → InvalidFilterError',
    () => parseCollectionFilter({ id: 999, filter: null } as unknown as CollectionRow),
    'InvalidFilterError');
  expectThrows('filter 不是合法 JSON → InvalidFilterError',
    () => parseCollectionFilter({ id: 998, filter: '{oops' } as unknown as CollectionRow),
    'InvalidFilterError');
  expectThrows('limit 非整数 → InvalidFilterError',
    () => resolveRuleItems(
      db,
      [{ id: 997, filter: JSON.stringify({ kind: 'movie' }) } as unknown as CollectionRow],
      { limitPerCollection: 1.5 },
    ),
    'InvalidFilterError');

  // 值注入串：编译成功但作为参数 → 执行后 0 行
  const injFilter: CanonicalFilter = { all: [{ f: 'kind', op: 'eq', v: "' OR 1=1 --" }], any: [], sort: [] };
  const inj = compilePredicate(injFilter);
  expect('★ 注入串作为**参数**（不进 SQL 结构）', inj.sql === 'work.kind = ?');
  const injRows = loadWorksByPredicate(db, inj, { limit: 100 });
  expect(`★ 注入串执行结果 0 行（实际 ${injRows.length}）`, injRows.length === 0);

  // ------------------------------------------------------------ G3 legacy 转换
  console.log('\n=== G3. legacy → canonical ===');
  const l1 = legacyToCanonical({ kind: 'movie', ratingMin: 8.5, sort: 'rating' });
  expect('{kind, ratingMin, sort:rating} → all 两条 + sort rating desc',
    l1.all.length === 2 && l1.all[1]!.v === 8.5 && l1.sort[0]!.f === 'rating' && l1.sort[0]!.dir === 'desc');
  const l2 = legacyToCanonical({ kind: 'movie', genres: ['科幻'] });
  expect('genres → any.has_any', l2.any.length === 1 && l2.any[0]!.op === 'has_any');
  const l3 = legacyToCanonical({ kind: 'movie', progress: true });
  expect('★ A2 legacy progress → all.progress eq true（playback_state 语义）',
    l3.all.some((c) => c.f === 'progress' && c.v === true));
  const l4 = legacyToCanonical({ kind: 'movie', favorite: true });
  expect('favorite → all.favorite eq true', l4.all.some((c) => c.f === 'favorite' && c.v === true));
  const l5 = legacyToCanonical({ quality: '4K HDR' });
  expect("quality → all.quality eq '4K HDR'（不带 kind）",
    l5.all.length === 1 && l5.all[0]!.f === 'quality' && !l5.all.some((c) => c.f === 'kind'));
  const l6 = legacyToCanonical({ yearFrom: 2000, yearTo: 2020 });
  expect('yearFrom/YearTo → gte/lte',
    l6.all.some((c) => c.f === 'year' && c.op === 'gte') && l6.all.some((c) => c.f === 'year' && c.op === 'lte'));
  expect("sort 'added' → created_at desc",
    legacyToCanonical({ sort: 'added' }).sort[0]!.f === 'created_at');
  expect("sort 'yearAsc' → year asc", legacyToCanonical({ sort: 'yearAsc' }).sort[0]!.dir === 'asc');
  expect('★ A4 sort title → title asc（字节序）', legacyToCanonical({ sort: 'title' }).sort[0]!.f === 'title');
  expect('空 legacy → 全空组', JSON.stringify(legacyToCanonical({})) === '{"all":[],"any":[],"sort":[]}');
  expectThrows('people 维度 → InvalidFilterError（不静默丢弃）',
    () => legacyToCanonical({ people: ['诺兰'] }), 'InvalidFilterError');
  expectThrows('未知 legacy sort → InvalidFilterError',
    () => legacyToCanonical({ sort: 'nope' }), 'InvalidFilterError');
  // ★ 20 条里的代表：c_m_top 已按 A1 落 8.5
  const lTop = legacyToCanonical({ kind: 'movie', ratingMin: 8.5, sort: 'rating' });
  expect('★ A1 落库值 8.5（原 8.4 已按裁决改）', lTop.all[1]!.v === 8.5);
  expect('★ c_s_top 9.0 / c_a_top 8.8 是各自阈值，不被 A1 影响',
    legacyToCanonical({ ratingMin: 9.0 }).all[0]!.v === 9.0
    && legacyToCanonical({ ratingMin: 8.8 }).all[0]!.v === 8.8);

  // --------------------------------------------------------- G4 UNION ALL 批量
  console.log('\n=== G4. UNION ALL 批量解算 ===');
  const cAll = mkRule(db, '全部电影', { kind: 'movie' });
  const cTop = mkRule(db, '高分电影', { kind: 'movie', ratingMin: 8.5, sort: 'rating' });
  const cProg = mkRule(db, '继续观看', { kind: 'movie', progress: true });
  const cFav = mkRule(db, '我的收藏', { kind: 'movie', favorite: true });
  const c4k = mkRule(db, '我的 4K 收藏', { quality: '4K HDR' });
  const cAnime = mkRule(db, '高分动漫', { kind: 'anime', ratingMin: 8.8, sort: 'rating' });

  const cols: CollectionRow[] = [
    { id: cAll, filter: JSON.stringify({ kind: 'movie' }) },
    { id: cTop, filter: JSON.stringify({ kind: 'movie', ratingMin: 8.5, sort: 'rating' }) },
    { id: cProg, filter: JSON.stringify({ kind: 'movie', progress: true }) },
    { id: cFav, filter: JSON.stringify({ kind: 'movie', favorite: true }) },
    { id: c4k, filter: JSON.stringify({ quality: '4K HDR' }) },
    { id: cAnime, filter: JSON.stringify({ kind: 'anime', ratingMin: 8.8, sort: 'rating' }) },
  ] as unknown as CollectionRow[];

  const batch = counted(() => resolveRuleItems(db, cols));
  expect(`★ 6 个 rule 合集 = ${batch.n} 次查询（预算 1）`, batch.n === 1);
  expect('全部电影 = 5 部（软删不算）', batch.value.get(cAll)?.length === 5);
  expect(`高分电影（rating >= 8.5）按 rating 降序: ${batch.value.get(cTop)?.join(',')}`,
    JSON.stringify(batch.value.get(cTop)) === JSON.stringify([w1, w3]));   // w4 只有 8.2，排除
  expect('继续观看 = 只有 w1（w2 已看完、w3 只在 watching 列表）',
    JSON.stringify(batch.value.get(cProg)) === JSON.stringify([w1]));
  expect('我的收藏 = w1, w3',
    JSON.stringify(batch.value.get(cFav)) === JSON.stringify([w1, w3]));
  expect(`★ 4K HDR 合集只有 w1（w2 是 4k+sdr）: ${batch.value.get(c4k)?.join(',')}`,
    JSON.stringify(batch.value.get(c4k)) === JSON.stringify([w1]));
  expect('高分动漫（跨 kind）', JSON.stringify(batch.value.get(cAnime)) === JSON.stringify([w5]));

  const limited = counted(() => resolveRuleItems(db, cols, { limitPerCollection: 2 }));
  expect(`各分支 LIMIT 独立生效（高分电影 → 2 条）: ${limited.value.get(cTop)?.length}`,
    limited.value.get(cTop)?.length === 2 && limited.value.get(cAll)?.length === 2);
  expect('★ LIMIT 不改变其他分支的条数', limited.value.get(cFav)?.length === 2);
  expect('limit 仍是 1 次查询', limited.n === 1);

  const fnLimit = resolveRuleItems(db, cols, { limitPerCollection: (c) => (c.id === cAll ? 1 : 100) });
  expect('limitPerCollection 支持按 collection 决定', fnLimit.get(cAll)?.length === 1);
  expect('不传 limit → 不限', (resolveRuleItems(db, cols).get(cAll)?.length ?? 0) === 5);

  expect('★ 空结果分支不报错，返回 []',
    JSON.stringify(resolveRuleItems(db, [{ id: 777, filter: JSON.stringify({ kind: 'nope' }) } as unknown as CollectionRow])
      .get(777)) === '[]');
  expect('0 个合集 → 0 次查询', counted(() => resolveRuleItems(db, [])).n === 0);

  // ------------------------------------------------------------- G5 与 L3 对接
  console.log('\n=== G5. 注入 L3（不改 L3 一行代码）===');
  const secA = insertSection(db, { channel_id: 'movie', name: '浏览', kind: 'system', sort_order: 1 });
  const realTop = insertCollection(db, {
    name: '高分电影', channel_id: 'movie', section_id: secA, source: 'rule', sort_order: 1,
    filter: JSON.stringify({ kind: 'movie', ratingMin: 8.5, sort: 'rating' }),
  });
  const realManual = insertCollection(db, {
    name: '手选', channel_id: 'movie', section_id: secA, source: 'manual', sort_order: 2,
  });
  addCollectionItem(db, realManual, w2, 0);
  addCollectionItem(db, realManual, w3, 1);

  const treeCounted = counted(() => loadChannelTree(db, 'movie', { itemResolver: makeRuleResolver(db) }));
  expect(`★ loadChannelTree 注入后 = ${treeCounted.n} 次（L3 9 + L4 1 = 10）`, treeCounted.n === 10);
  expect('★ ≤ 10 预算仍成立', treeCounted.n <= 10);
  const tree = treeCounted.value;
  const topBundle = tree?.collections.find((b) => b.collection.id === realTop);
  expect(`rule 合集在大厅里有条目了（${topBundle?.items.length} 条）`, topBundle?.items.length === 2);
  expect('itemCount = 真实条数 2', topBundle?.itemCount === 2);
  expect('manual 合集不受影响',
    tree?.collections.find((b) => b.collection.id === realManual)?.items.length === 2);
  expect('★ L4 不产出 UI 字段（bundle 键仍是 5 个）',
    Object.keys(topBundle?.items[0] ?? {}).sort().join(',') === 'favorite,genres,poster,progress,work');

  // scope → predicate
  const scopeRows = loadWorksByPredicate(db, compileScope(JSON.stringify({ kind: 'anime' })), { limit: 50 });
  expect(`compileScope({kind:'anime'}) → 1 部（${scopeRows.length}）`, scopeRows.length === 1);
  const scopeAll = loadWorksByPredicate(db, compileScope(null), { limit: 50 });
  expect('scope 为空 → 不过滤（1 = 1）', scopeAll.length === 6);

  // ------------------------------------------------------------- G6 quality
  console.log('\n=== G6. quality resolver（独立 · 1 次查询）===');
  const q = counted(() => resolveQuality(db, [w1, w2, w3, w4, w5, w6, 99999]));
  expect(`★ ${q.n} 次查询（批量，不是 N 次）`, q.n === 1);
  expect(`4k + dv → '${q.value.get(w1)}'`, q.value.get(w1) === '4K HDR');
  expect(`★ 4k + sdr → '${q.value.get(w2)}'（sdr 不是 HDR）`, q.value.get(w2) === '4K');
  expect(`1080p + null → '${q.value.get(w3)}'`, q.value.get(w3) === '1080p');
  expect(`1080p + hdr10 → '${q.value.get(w4)}'`, q.value.get(w4) === '1080p HDR');
  expect(`720p → '${q.value.get(w5)}'`, q.value.get(w5) === '720p');
  expect(`other → null（不编造）: ${q.value.get(w6)}`, q.value.get(w6) === null);
  expect('★ 无 primary / 不存在 → null（且条目存在）',
    q.value.has(99999) && q.value.get(99999) === null);
  expect('★ 请求的 id 全部有条目（不区分 undefined/null）', q.value.size === 7);
  expect('qualityOf(null) → null', qualityOf(null) === null);

  // ------------------------------------------------------- G7 quality 反解过滤
  console.log('\n=== G7. quality 作为过滤条件（反解）===');
  const only4kHdr = resolveRuleItems(db, [{ id: 1, filter: JSON.stringify({ quality: '4K HDR' }) } as unknown as CollectionRow]);
  expect(`'4K HDR' 不含无 HDR 的 4K: ${only4kHdr.get(1)?.join(',')}`,
    JSON.stringify(only4kHdr.get(1)) === JSON.stringify([w1]));
  const only4k = resolveRuleItems(db, [{ id: 2, filter: JSON.stringify({ quality: '4K' }) } as unknown as CollectionRow]);
  expect(`'4K' 不含带 HDR 的 4K: ${only4k.get(2)?.join(',')}`,
    JSON.stringify(only4k.get(2)) === JSON.stringify([w2]));
  const p1080 = resolveRuleItems(db, [{ id: 3, filter: JSON.stringify({ quality: '1080p' }) } as unknown as CollectionRow]);
  expect(`★ '1080p' 不含 HDR 的 1080p（w4 是 '1080p HDR'）: ${p1080.get(3)?.join(',')}`,
    JSON.stringify(p1080.get(3)) === JSON.stringify([w3]));
  expect("★ '1080p HDR' 命中 w4",
    JSON.stringify(resolveRuleItems(db, [{ id: 9, filter: JSON.stringify({ quality: '1080p HDR' }) } as unknown as CollectionRow]).get(9))
      === JSON.stringify([w4]));

  // ------------------------------------------------------------------- G8 收尾
  console.log('\n=== G8. A1 阈值与稳定性 ===');
  const top85 = loadWorksByPredicate(db, compilePredicate(legacyToCanonical({ kind: 'movie', ratingMin: 8.5 })), { limit: 50 });
  expect(`A1：rating >= 8.5 → ${top85.length} 部（rating NULL 的被排除）`,
    top85.length === 2 && top85.every((b) => (b.work.rating ?? 0) >= 8.5));
  const repeat = resolveRuleItems(db, cols);
  expect('重复调用结果一致（纯解算，无副作用）',
    JSON.stringify(repeat.get(cTop)) === JSON.stringify(batch.value.get(cTop)));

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
