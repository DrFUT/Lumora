#!/usr/bin/env node
/**
 * MyCinema · Parser 层单测（P9 Step 3 · S3）
 *
 * ★ Parser 是**纯函数**：零 IO、零数据库。这里不连任何数据库，也不碰磁盘。
 *
 * 覆盖（用户确认的第一版范围）：
 *   电影：标题 + 年份
 *   剧集：SxxExx / 第xx集
 *   动漫：基础字幕组 + 集数
 *   以及：归一化、去噪、版本标签、失败兜底
 *
 * 运行（零依赖）：
 *   node --experimental-strip-types --experimental-sqlite tools/parser_check.ts
 *
 * 退出码 0 = 全通过。
 */

import {
  parseFileName, cleanTitle, versionLabelFromTags, stripExtension,
} from '../repository/parser.ts';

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
function includes(arr: readonly string[], item: string, msg: string): void {
  if (arr.includes(item)) ok(msg);
  else fail(`${msg} —— ${item} 不在 ${JSON.stringify(arr)}`);
}

console.log('\n=== Parser 单测（纯函数，零 IO）===\n');

// ---------------------------------------------------------------- 电影

console.log('-- 电影：标题 + 年份 --');

const p1 = parseFileName(
  'Interstellar.2014.2160p.BluRay.x265.10bit.HDR.TrueHD.Atmos.7.1-TERMiNAL.mkv',
);
eq(p1.title, 'Interstellar', '全标签电影：标题');
eq(p1.year, 2014, '全标签电影：年份');
eq(p1.kindHint, 'movie', '全标签电影：类型');
eq(p1.releaseGroup, 'TERMiNAL', '全标签电影：发布组（-TERMiNAL）');
includes(p1.tags, '2160p', '全标签电影：tags 含 2160p');
includes(p1.tags, 'truehd', '全标签电影：tags 含 truehd');
eq(p1.confidence >= 0.9, true, '全标签电影：置信度 ≥ 0.9');
eq(p1.season, null, '全标签电影：无季');
eq(p1.episode, null, '全标签电影：无集');

const p2 = parseFileName('星际穿越.2014.mkv');
eq(p2.title, '星际穿越', '中文电影：标题');
eq(p2.year, 2014, '中文电影：年份');

const p3 = parseFileName('Dune.2021.2160p.WEB-DL.DV.Atmos.mkv');
eq(p3.title, 'Dune', '★ 连字符来源词：标题未被 WEB-DL 污染');
includes(p3.tags, 'web-dl', '★ 连字符来源词：WEB-DL 作为整体进 tags（不是 WEB / DL）');
includes(p3.tags, 'dv', '连字符来源词：DV 进 tags');

const p4 = parseFileName('Arrival.mkv');
eq(p4.year, null, '无年份电影：year = null（不猜）');
eq(p4.confidence < 0.9, true, '无年份电影：置信度下降');

// ---------------------------------------------------------------- 剧集

console.log('\n-- 剧集：SxxExx / 第xx集 --');

const p5 = parseFileName('The.Boys.S01E01.1080p.WEB-DL.mkv');
eq(p5.title, 'The Boys', 'SxxExx：标题');
eq(p5.season, 1, 'SxxExx：季');
eq(p5.episode, 1, 'SxxExx：集');
eq(p5.kindHint, 'series', 'SxxExx：类型');

const p6 = parseFileName('The.Boys.S02E03.1080p.mkv');
eq(p6.season, 2, 'SxxExx：第二季');
eq(p6.episode, 3, 'SxxExx：第三集');

const p7 = parseFileName('权力的游戏 第3集.mkv');
eq(p7.episode, 3, '中文集号：第3集');
eq(p7.season, 1, '中文集号：无季号 → 默认 Season 1');
eq(p7.kindHint, 'series', '中文集号：类型');

const p8 = parseFileName('庆余年.S01E02.1080p.mkv');
eq(p8.title, '庆余年', '中文剧集：标题');
eq(p8.episode, 2, '中文剧集：集号');

// ---------------------------------------------------------------- 动漫

console.log('\n-- 动漫：字幕组 + 集数 --');

const p9 = parseFileName(
  '[LoliHouse] 葬送的芙莉莲 - 05 [WebRip 1080p HEVC-10bit AAC].mkv',
  { contentKind: 'anime' },
);
eq(p9.kindHint, 'anime', '动漫：类型');
eq(p9.releaseGroup, 'LoliHouse', '动漫：字幕组');
eq(p9.absoluteEpisode, 5, '动漫：绝对集数 05');
eq(p9.episode, null, '动漫：无季集号（只有绝对集数）');
eq(p9.title.includes('葬送的芙莉莲'), true, '动漫：中文标题');

const p10 = parseFileName('[LoliHouse] 葬送的芙莉莲 - 01 [WebRip 1080p].mkv');
eq(p10.absoluteEpisode, 1, '动漫：第 01 集');

const p11 = parseFileName('[Group] 葬送的芙莉莲 - OVA [1080p].mkv');
eq(p11.releaseGroup, 'Group', '动漫 OVA：字幕组仍命中');
eq(p11.absoluteEpisode, null, '★ 动漫 OVA：第一版不解析特殊集（后续扩展）');

// ---------------------------------------------------------------- 归一化

console.log('\n-- 归一化与兜底 --');

eq(cleanTitle('The.Matrix'), cleanTitle('the matrix'), 'cleanTitle：大小写不敏感');
eq(cleanTitle('WALL·E'), 'wall e', 'cleanTitle：特殊标点 → 空格');
eq(cleanTitle('  Spider-Man  '), 'spider man', 'cleanTitle：连字符与空白归一');
eq(cleanTitle('星际穿越'), '星际穿越', 'cleanTitle：中文原样保留（不转拼音）');

const p12 = parseFileName('2014.mkv');
eq(p12.confidence, 0, '★ 无标题：置信度 0（进待确认队列）');

const p13 = parseFileName('S01E02.mkv', { dirTitle: '庆余年' });
eq(p13.title, '庆余年', '★ 文件名无标题：回退到父目录名');

eq(stripExtension('a.mkv'), 'a', 'stripExtension：剥掉视频扩展名');
eq(stripExtension('a.srt'), 'a.srt', 'stripExtension：非视频扩展名不动（字幕不是视频文件）');
eq(stripExtension('noext'), 'noext', 'stripExtension：无扩展名');

const p14 = parseFileName('Movie.Title.1080p.mkv', { contentKind: 'anime' });
eq(p14.kindHint, 'anime', '★ 库类型先验：anime 库里的电影式命名 → anime');

// ---------------------------------------------------------------- 版本标签

console.log('\n-- 版本标签 --');

eq(
  versionLabelFromTags(parseFileName('Interstellar.2014.2160p.BluRay.HDR-TERMiNAL.mkv')),
  '4K HDR BluRay TERMiNAL',
  'version_label：4K + HDR + BluRay + 组',
);
eq(
  versionLabelFromTags(parseFileName('Dune.2021.2160p.WEB-DL.DV.mkv')),
  '4K DV WEB-DL',
  'version_label：DV 优先于 HDR',
);
eq(
  versionLabelFromTags(parseFileName('Movie.1080p.BluRay.x264.mkv')),
  '1080p BluRay',
  'version_label：1080p BluRay',
);
eq(versionLabelFromTags(parseFileName('Arrival.mkv')), '默认', 'version_label：无标签 → 默认');

// ---------------------------------------------------------------- 汇总

console.log(`\n=== ${pass} 项通过，${fails.length} 项失败 ===\n`);
if (fails.length > 0) {
  fails.forEach((f) => console.log(`  · ${f}`));
  process.exit(1);
}
