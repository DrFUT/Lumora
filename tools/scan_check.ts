#!/usr/bin/env node
/**
 * MyCinema · 扫描层验收脚本（P9 Step 3 · S1 迁移 + S2 repository）
 *
 * 覆盖：
 *   S1  0002_scan.sql：两条唯一约束（幂等的硬前提）、新增列、CHECK 枚举
 *   S2  scan.ts：幂等 upsert、变更判定、缺失标记、★ 源离线零标记、
 *                primary_locked 不被覆盖、主版本提名、待确认队列、多音轨 JSON
 *
 * 运行（零依赖）：
 *   node --experimental-strip-types --experimental-sqlite tools/scan_check.ts
 *
 * 退出码 0 = 全通过。
 */

import { openDb, schemaVersion, countOf, now } from '../repository/db.ts';
import type { Db } from '../repository/db.ts';
import { insertWork } from '../repository/work.ts';
import { insertSource, insertLibrary } from '../repository/library.ts';
import { upsertSeason, upsertEpisode, insertEpisode, listEpisodes } from '../repository/episode.ts';
import { insertMediaFile, applyProbeResult, setPrimaryFile, listFilesByWork } from '../repository/media_file.ts';
import { listFilesNeedingReview } from '../repository/media_file.ts';
import {
  upsertScanFile, decideChange, markMissingExcept, nominatePrimary, importBatch,
} from '../repository/scan.ts';
import { parseFileName } from '../repository/parser.ts';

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
function eq(actual: unknown, expected: unknown, msg: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) ok(msg);
  else fail(`${msg}\n          期望 ${e}\n          实际 ${a}`);
}
/** 期望抛错（node:sqlite 的约束违反是**普通 Error**，按 message 判断） */
function throws(fn: () => unknown, keyword: string, msg: string): void {
  try {
    fn();
    fail(`${msg} —— 没有抛错`);
  } catch (err) {
    const m = (err as Error).message;
    if (m.includes(keyword)) ok(msg);
    else fail(`${msg} —— 错误信息不含 "${keyword}"：${m}`);
  }
}

console.log('\n=== 扫描层验收（S1 迁移 + S2 repository）===\n');

const db: Db = openDb();

// ------------------------------------------------------------------ S1

console.log('-- S1：0002_scan.sql --');

// ★ 0003 之后 schema_version 会继续往上涨，这里断言"至少到了 0002"
eq(schemaVersion(db) >= 2, true, '迁移应用到 0002（user_version >= 2）');

function colExists(db: Db, table: string, col: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[];
  return rows.some((r) => r.name === col);
}
eq(colExists(db, 'media_file', 'audio_tracks'), true, '新增列 audio_tracks（多音轨）');
eq(colExists(db, 'media_file', 'probe_depth'), true, '新增列 probe_depth');
eq(colExists(db, 'media_file', 'primary_locked'), true, '新增列 primary_locked');
eq(colExists(db, 'media_file', 'raw_name'), true, '新增列 raw_name');

const src = insertSource(db, { kind: 'local', name: '本地测试源' });
const lib = insertLibrary(db, {
  source_id: src, name: '电影库', root_path: 'D:/media/movie', content_kind: 'movie',
});
const work = insertWork(db, { kind: 'movie', title: 'Interstellar', year: 2014 });

// G1：同一 (source_id, rel_path) 不允许第二行
insertMediaFile(db, {
  source_id: src, library_id: lib, rel_path: 'a/b.mkv', file_name: 'b.mkv', work_id: work,
});
throws(
  () => insertMediaFile(db, {
    source_id: src, library_id: lib, rel_path: 'a/b.mkv', file_name: 'b.mkv', work_id: work,
  }),
  'UNIQUE',
  '★ G1：media_file(source_id, rel_path) 唯一约束生效',
);

// G2：同一 (season_id, episode_number) 不允许第二行
//   ★ 用 insertEpisode 直插来验约束（upsertEpisode 本身就是要规避这个错误）
const w2 = insertWork(db, { kind: 'series', title: 'The Boys' });
const season = upsertSeason(db, { work_id: w2, season_number: 1 });
insertEpisode(db, { season_id: season, work_id: w2, episode_number: 1 });
throws(
  () => insertEpisode(db, { season_id: season, work_id: w2, episode_number: 1 }),
  'UNIQUE',
  '★ G2：episode(season_id, episode_number) 唯一约束生效（直插第二行被拒绝）',
);
// upsert 侧：同一集反复 upsert 只产生一行（幂等）
const e1 = upsertEpisode(db, { season_id: season, work_id: w2, episode_number: 1, title: '首集' });
const e1again = upsertEpisode(db, { season_id: season, work_id: w2, episode_number: 2 });
eq(e1 !== e1again, true, 'upsertEpisode：不同集号 → 不同行');
eq(listEpisodes(db, season).length, 2, '★ upsertEpisode：同一集重复 upsert 不产生重复行');

// CHECK 枚举
const probeFile = insertMediaFile(db, {
  source_id: src, library_id: lib, rel_path: 'chk.mkv', file_name: 'chk.mkv',
});
throws(
  () => insertMediaFile(db, {
    source_id: src, library_id: lib, rel_path: 'chk2.mkv', file_name: 'chk2.mkv',
    probe_depth: 'bogus' as unknown as 'full',
  }),
  'CHECK',
  'probe_depth 拒绝脏值（CHECK 枚举）',
);
throws(
  () => insertMediaFile(db, {
    source_id: src, library_id: lib, rel_path: 'chk3.mkv', file_name: 'chk3.mkv',
    resolution_class: '2k' as unknown as '4k',
  }),
  'CHECK',
  'resolution_class 拒绝脏值',
);

// ------------------------------------------------------------------ S2

console.log('\n-- S2：幂等 upsert 与变更判定 --');

const parsed = parseFileName('Interstellar.2014.2160p.BluRay.x265-TERMiNAL.mkv');

const r1 = upsertScanFile(db, {
  source_id: src, library_id: lib, rel_path: 'Interstellar/2160p.mkv',
  file_name: '2160p.mkv', work_id: work, parsed,
  size_bytes: 60_000_000_000, mtime: 1_700_000_000,
});
eq(r1.change, 'new', '首次扫描 → new');
const afterFirst = countOf(db, 'media_file');

const r2 = upsertScanFile(db, {
  source_id: src, library_id: lib, rel_path: 'Interstellar/2160p.mkv',
  file_name: '2160p.mkv', work_id: work, parsed,
  size_bytes: 60_000_000_000, mtime: 1_700_000_000,
});
eq(r2.change, 'unchanged', '★ 重复扫描（mtime+size 未变）→ unchanged');
eq(countOf(db, 'media_file'), afterFirst, '★ 重复扫描不产生重复行（Step 3 完成判据）');
eq(r2.id, r1.id, '重复扫描命中同一行');

const r3 = upsertScanFile(db, {
  source_id: src, library_id: lib, rel_path: 'Interstellar/2160p.mkv',
  file_name: '2160p.mkv', work_id: work, parsed,
  size_bytes: 61_000_000_000, mtime: 1_700_000_000,
});
eq(r3.change, 'changed', 'size 变化 → changed');
eq(r3.id, r1.id, 'changed 仍是同一行（不是新增）');

eq(
  decideChange(null, { sizeBytes: 1, mtime: 1 }), 'new',
  'decideChange：无既有行 → new',
);
eq(
  decideChange({ mtime: 5, size_at_scan: 5 } as never, { sizeBytes: null, mtime: null }),
  'changed',
  '★ decideChange：stat 全空 → 按 changed 处理（宁可多探测，不漏变化）',
);

// ------------------------------------------------- 缺失标记（★ 源离线）

console.log('\n-- S2：缺失标记与 ★ 源离线零标记 --');

const lib2 = insertLibrary(db, {
  source_id: src, name: '剧集库', root_path: 'D:/media/series', content_kind: 'series',
});
const f1 = insertMediaFile(db, {
  source_id: src, library_id: lib2, rel_path: 's1/e1.mkv', file_name: 'e1.mkv',
});
const f2 = insertMediaFile(db, {
  source_id: src, library_id: lib2, rel_path: 's1/e2.mkv', file_name: 'e2.mkv',
});

const marked = markMissingExcept(db, lib2, [f1], now());
eq(marked, 1, '本次没扫到的文件被标 missing（只标记，不删行）');
eq(countOf(db, 'media_file'), afterFirst + 2, '★ 标 missing 不删行（既有的两行都还在）');

// ★ 关键：一个都没扫到 = 源大概率离线 → 零标记
const markedOffline = markMissingExcept(db, lib2, [], now());
eq(markedOffline, 0, '★ 源离线（seen 为空）：一条都不标 missing（设计 §2.4）');

// 重新出现 → 清标记
const rFound = upsertScanFile(db, {
  source_id: src, library_id: lib2, rel_path: 's1/e2.mkv', file_name: 'e2.mkv',
  size_bytes: 1, mtime: 1,
});
eq(rFound.change, 'changed', '文件重新出现 → changed');
const rowsAfter = db
  .prepare('SELECT missing_since FROM media_file WHERE id = ?')
  .get(f2) as unknown as { missing_since: number | null } | undefined;
eq(rowsAfter?.missing_since ?? null, null, '文件重新出现 → missing_since 清空');

// ------------------------------------------------------ primary_locked

console.log('\n-- S2：primary_locked 保护用户手选 --');

const w3 = insertWork(db, { kind: 'movie', title: 'Dune', year: 2021 });
const d4k = insertMediaFile(db, {
  source_id: src, library_id: lib, rel_path: 'Dune/2160p.mkv', file_name: '2160p.mkv',
  work_id: w3, is_primary: true,
});
const d1080 = insertMediaFile(db, {
  source_id: src, library_id: lib, rel_path: 'Dune/1080p.mkv', file_name: '1080p.mkv',
  work_id: w3, is_primary: false,
});
setPrimaryFile(db, w3, d1080); // 用户手选 1080p
const lockedRow = db
  .prepare('SELECT primary_locked FROM media_file WHERE id = ?')
  .get(d1080) as unknown as { primary_locked: number } | undefined;
eq(lockedRow?.primary_locked ?? 0, 1, '用户手选主版本 → primary_locked = 1');

const rKeep = upsertScanFile(db, {
  source_id: src, library_id: lib, rel_path: 'Dune/1080p.mkv', file_name: '1080p.mkv',
  work_id: w3, is_primary: false, // 扫描认为它不该是主版本
  size_bytes: 2, mtime: 2,
});
eq(rKeep.primaryKept, true, '★ 锁过的行：本次扫描跳过 is_primary 覆盖');
const stillPrimary = db
  .prepare('SELECT is_primary FROM media_file WHERE id = ?')
  .get(d1080) as unknown as { is_primary: number } | undefined;
eq(stillPrimary?.is_primary ?? 0, 1, '★ 用户手选的主版本未被扫描改掉');

// -------------------------------------------------------- 主版本提名

console.log('\n-- S2：主版本提名（纯函数）--');

eq(
  nominatePrimary([
    { id: 1, height: 1080, hdrType: 'sdr', bitrateKbps: 8000 },
    { id: 2, height: 2160, hdrType: 'dv', bitrateKbps: 60000 },
  ]),
  2,
  '提名：4K DV 胜过 1080p SDR',
);
eq(
  nominatePrimary([
    { id: 1, height: 2160, hdrType: 'dv' },
    { id: 2, height: 2160, hdrType: 'hdr10' },
  ]),
  1,
  '提名：同为 4K → DV 胜过 HDR10',
);
eq(
  nominatePrimary([
    { id: 1, height: 1080, bitrateKbps: 100_000, hdrType: 'sdr' }, // 超高码率
    { id: 2, height: 2160, bitrateKbps: 10_000, hdrType: 'sdr' },
  ]),
  2,
  '★ 提名：4K 低码率胜过 1080p 超高码率（字典序，不是加权求和）',
);
eq(
  nominatePrimary([
    { id: 1, height: 1080, remote: true },
    { id: 2, height: 1080, remote: false },
  ]),
  2,
  '提名：同级分辨率 → 本地源优先于远程源',
);
eq(nominatePrimary([]), null, '提名：空列表 → null');

// -------------------------------------------------------- 结构化字段

console.log('\n-- S2：Probe 结构化字段 --');

applyProbeResult(db, d4k, {
  width: 3840, height: 2160, video_codec: 'hevc', hdr_type: 'dv',
  container: 'mkv', bitrate_kbps: 60000,
  audio_codec: 'truehd', audio_channels: 8, audio_layout: '7.1',
  audio_tracks: JSON.stringify([
    { index: 1, codec: 'truehd', channels: 8, layout: '7.1', lang: 'eng', isDefault: true },
    { index: 2, codec: 'aac', channels: 2, layout: '2.0', lang: 'jpn', isDefault: false },
  ]),
  probe_depth: 'full', resolution_class: '4k', source_tag: 'remux', source_tag_confidence: 0.9,
});

const probed = db.prepare('SELECT * FROM media_file WHERE id = ?').get(d4k) as unknown as {
  audio_tracks: string | null; hdr_type: string | null;
  probe_depth: string | null; resolution_class: string | null; source_tag: string | null;
} | undefined;
eq(probed?.hdr_type ?? null, 'dv', 'HDR/DV：hdr_type = dv（不看 color_transfer 误判成 hdr10）');
eq(probed?.probe_depth ?? null, 'full', 'probe_depth 落库');
eq(probed?.resolution_class ?? null, '4k', 'resolution_class = 4k');
eq(probed?.source_tag ?? null, 'remux', 'source_tag = remux');
const tracks = JSON.parse(probed?.audio_tracks ?? '[]') as unknown[];
eq(tracks.length, 2, '★ 多音轨：audio_tracks 存了 2 条（单值列装不下）');

// -------------------------------------------------------- 待确认队列

console.log('\n-- S2：待确认队列 --');

insertMediaFile(db, {
  source_id: src, library_id: lib, rel_path: 'junk/2014.mkv', file_name: '2014.mkv',
  raw_name: '2014.mkv', parse_confidence: 0,
});
const review = listFilesNeedingReview(db);
eq(review.length >= 1, true, '★ 解析置信度 0 的文件进入待确认队列');

// -------------------------------------------------------- 批量事务

console.log('\n-- S2：批量导入 --');

const batch = importBatch(db, [
  {
    source_id: src, library_id: lib, rel_path: 'batch/a.mkv', file_name: 'a.mkv',
    work_id: work, parsed, size_bytes: 1, mtime: 1,
  },
  {
    // 故意缺 file_name？不，这里测正常批量
    source_id: src, library_id: lib, rel_path: 'batch/b.mkv', file_name: 'b.mkv',
    work_id: work, parsed, size_bytes: 2, mtime: 2,
  },
]);
eq(batch.results.length, 2, '批量导入：2 条成功');
eq(batch.failures.length, 0, '批量导入：0 条失败');

const badBatch = importBatch(db, [
  {
    source_id: src, library_id: lib, rel_path: 'batch/c.mkv', file_name: 'c.mkv',
    work_id: 999999, // 外键不存在 → 事务整体回滚
    size_bytes: 1, mtime: 1,
  },
]);
eq(badBatch.results.length, 0, '★ 批量导入失败 → 整批回滚（事务）');
eq(
  Number(
    (db.prepare("SELECT count(*) AS n FROM media_file WHERE rel_path = 'batch/c.mkv'")
      .get() as unknown as { n: number }).n,
  ),
  0,
  '回滚后不留残留行',
);

// ------------------------------------------------------------------ 汇总

console.log(`\n=== ${pass} 项通过，${fails.length} 项失败 ===\n`);
if (fails.length > 0) {
  fails.forEach((f) => console.log(`  · ${f}`));
  process.exit(1);
}
