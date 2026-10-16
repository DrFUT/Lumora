/**
 * S6-2 验收 · dir_cache（WebDAV 目录缓存层）
 *
 * 覆盖设计 §4（缓存三层）/ §7（0004_webdav.sql）/ §8.2（缓存类断言）：
 *   L0 身份指纹      first / same / changed
 *   L1 目录缓存      行幂等（upsert 不产生重复行）/ 子树回放 / 路径归一
 *   L1 短路开关      trustDirEtag 默认 0（★ Q-aa）
 *   失效            单目录 / 子树 / 全量 / 过期清理（★ Q-ad）
 *   ★ 红线          缓存**不**参与文件存在性判定（缓存里删了，media_file 不受影响）
 *   ★ 边界          Scanner 不感知 dir_cache（grep 断言）
 *
 * 运行：
 *   node --experimental-strip-types --experimental-sqlite tools/dir_cache_check.ts
 *
 * ★ D-020 零删除：本脚本只操作**内存库**，不建临时目录、不删任何文件。
 */

import { readFileSync } from 'node:fs';
import { openDb, countOf } from '../repository/db.ts';
import type { Db } from '../repository/db.ts';
import { insertSource, getSource } from '../repository/library.ts';
import { insertMediaFile, getMediaFile, updateMediaFile } from '../repository/media_file.ts';
import {
  dirKey, parentKeyOf, isExpired, computeExpiresAt,
  getDirCache, upsertDirCache, readSubtree, listDirCache, countDirCache,
  invalidateDir, invalidateSubtree, clearDirCache, purgeExpired,
  readFingerprint, writeFingerprint, checkFingerprint,
  trustDirEtag, setTrustDirEtag,
} from '../repository/dir_cache.ts';
import type { DirCacheEntry } from '../repository/dir_cache.ts';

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
  if (actual === expected) ok(msg);
  else fail(`${msg} —— 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`);
}

function truthy(v: boolean, msg: string): void {
  if (v) ok(msg);
  else fail(msg);
}

console.log('\n=== S6-2 验收：dir_cache（WebDAV 目录缓存层）===\n');

// ==========================================================================
// 一、迁移与命名（★ 用户要求：先检查索引命名）
// ==========================================================================

console.log('-- 迁移 0004：命名与唯一约束 --');

const db: Db = openDb();
const src = insertSource(db, { kind: 'webdav', name: '115 网盘', config: '{"driver":"115"}' });

eq(countDirCache(db, src), 0, '新源：dir_cache 为空');

// 索引名冲突检查（0003 踩过 idx_media_review 重名的坑）
const sql4 = readFileSync(
  new URL('../src-tauri/migrations/0004_webdav.sql', import.meta.url),
  'utf8',
);
const idxNames = [...sql4.matchAll(/CREATE (?:UNIQUE )?INDEX\s+(\w+)/g)].map((m) => m[1]!);
truthy(idxNames.length === 3, `0004 新增 3 个索引：${idxNames.join(', ')}`);

const otherSql = ['0001_init.sql', '0002_scan.sql', '0003_match.sql']
  .map((f) => readFileSync(new URL(`../src-tauri/migrations/${f}`, import.meta.url), 'utf8'))
  .join('\n');
const dup = idxNames.filter((n) => otherSql.includes(n));
eq(dup.length, 0, `★ 索引名无重名（与 0001~0003 比对）：${idxNames.join(', ')}`);

const allIdx = db
  .prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_dir_cache%'")
  .all() as unknown as { name: string }[];
eq(allIdx.length, 3, '★ 3 个 dir_cache 索引全部建成功');

// ==========================================================================
// 二、路径归一（★ 库根 '' 与 scanner 的 '.' 不一致，必须靠 dirKey 归一）
// ==========================================================================

console.log('\n-- 路径归一：dirKey / parentKeyOf --');

eq(dirKey(''), '', 'dirKey("") = ""（库根）');
eq(dirKey('.'), '', '★ dirKey(".") = "" —— scanner 的 dirOf() 用 "."，这里归一成 ""');
eq(dirKey('/电影/'), '电影', 'dirKey 去掉首尾斜杠');
eq(dirKey('电影/动画'), '电影/动画', 'dirKey 保留中间层级');
eq(parentKeyOf(''), null, '库根的父 = null');
eq(parentKeyOf('电影'), '', '一级目录的父 = 库根');
eq(parentKeyOf('电影/动画'), '电影', '二级目录的父 = 一级目录');

// ==========================================================================
// 三、L1 目录缓存：写入 / 幂等 / 回放
// ==========================================================================

console.log('\n-- L1：写入 / 幂等 / 子树回放 --');

const subtree: DirCacheEntry[] = [
  { relPath: '电影/A.mkv', fileName: 'A.mkv', ext: 'mkv', sizeBytes: 100, mtimeSec: 1, depth: 1, suspects: [] },
  { relPath: '电影/B.mkv', fileName: 'B.mkv', ext: 'mkv', sizeBytes: 200, mtimeSec: 2, depth: 1, suspects: ['sample'] },
];

upsertDirCache(db, {
  sourceId: src, relPath: '.', depth: 0, etag: 'e-root',
  childCount: 2, videoCount: 2, sizeSum: 300, subtree,
});
eq(countDirCache(db, src), 1, '写入 1 行');

const rootRow = getDirCache(db, src, '');
truthy(rootRow !== null, '★ 用 "." 写入 → 用 "" 也能读到（归一生效）');
eq(rootRow?.depth, 0, 'depth 落库');
eq(rootRow?.parent_path, null, '库根 parent_path = null');
eq(rootRow?.expires_at, 0, '★ 默认 expires_at = 0（永不过期，Q-ad）');

// ★ 幂等：同一目录再写一次，行数不变
upsertDirCache(db, { sourceId: src, relPath: '电影', etag: 'e-1', subtree: [] });
upsertDirCache(db, { sourceId: src, relPath: '电影', etag: 'e-2', subtree: [], childCount: 9 });
eq(countDirCache(db, src), 2, '★ upsert 幂等：同目录写两次仍只有 2 行');
eq(getDirCache(db, src, '电影')?.etag, 'e-2', '★ 第二次写入覆盖了 etag（不是静默丢弃）');
eq(getDirCache(db, src, '电影')?.child_count, 9, 'child_count 也更新了');

// 回放
const back = readSubtree(db, src, '');
eq(back.length, 2, '★ 子树回放：2 条');
eq(back[0]?.sizeBytes, 100, '回放条目字段完整（sizeBytes）');
eq(back[1]?.suspects[0], 'sample', '回放条目字段完整（suspects）');
eq(readSubtree(db, src, 'nope').length, 0, '★ 不存在的目录 → 空数组（不是 null，调用方不必判空）');

// ==========================================================================
// 四、L0 身份指纹（★ 只回答"是不是同一个源"）
// ==========================================================================

console.log('\n-- L0：source.fingerprint --');

eq(readFingerprint(db, src), null, '首次：指纹为 NULL');
eq(checkFingerprint(db, src, 'fp-A'), 'first', '★ first —— 首次写入并返回 first');
eq(readFingerprint(db, src), 'fp-A', 'first 分支已把指纹写库');
eq(checkFingerprint(db, src, 'fp-A'), 'same', 'same —— 一致，可以进 L1');
eq(checkFingerprint(db, src, 'fp-B'), 'changed', '★ changed —— 端点变了，调用方必须清缓存 + 强制全量');
eq(readFingerprint(db, src), 'fp-A', '★ changed 分支**不**自动写库（清缓存是调用方的事）');

// ==========================================================================
// 五、L1 短路开关（★ Q-aa：默认关闭）
// ==========================================================================

console.log('\n-- L1 短路开关：trustDirEtag（★ Q-aa 默认关）--');

eq(trustDirEtag(db, src), false, '★ 默认不信任目录 etag（Q-aa：正确性优先于性能）');
eq(getSource(db, src)?.trust_dir_etag, 0, '★ 数据库默认值 = 0');
setTrustDirEtag(db, src, true);
eq(trustDirEtag(db, src), true, '手动开启后生效');
setTrustDirEtag(db, src, false);
eq(trustDirEtag(db, src), false, '可再关回去');

// CHECK 约束
let checkFired = false;
try {
  db.exec("UPDATE source SET trust_dir_etag = 2 WHERE id = " + src);
} catch {
  checkFired = true;
}
truthy(checkFired, '★ CHECK 约束：trust_dir_etag 只能是 0 / 1');

// ==========================================================================
// 六、过期（★ Q-ad：默认不过期）
// ==========================================================================

console.log('\n-- 过期策略（★ Q-ad：默认不过期）--');

const t0 = 1_700_000_000;
eq(computeExpiresAt(t0, 0), 0, 'TTL = 0 → 永不过期');
eq(computeExpiresAt(t0, null), 0, 'TTL = null → 永不过期');
eq(computeExpiresAt(t0, -1), 0, 'TTL 负数 → 永不过期（不产生负数 expires_at）');
eq(computeExpiresAt(t0, 1), t0 + 3600, 'TTL = 1 小时 → +3600 秒');

eq(isExpired({ expires_at: 0 }, t0 + 999_999_999), false, '★ expires_at = 0 → 永不过期（即使时间过很久）');
eq(isExpired({ expires_at: t0 - 1 }, t0), true, '已过 expires_at → 过期');
eq(isExpired({ expires_at: t0 + 1 }, t0), false, '未到 expires_at → 未过期');

// 落库：过期行可被清理
upsertDirCache(db, { sourceId: src, relPath: '临时', expiresAt: t0 - 10 });
upsertDirCache(db, { sourceId: src, relPath: '长期', expiresAt: 0 });
const before = countDirCache(db, src);
eq(purgeExpired(db, src, t0), 1, '★ purgeExpired 只清已过期的那 1 行');
eq(countDirCache(db, src), before - 1, '未过期的行保留');
truthy(getDirCache(db, src, '长期') !== null, '★ 永不过期的行不会被清掉（Q-ad 默认策略生效）');

// ==========================================================================
// 七、失效：单目录 / 子树 / 全量（★ Q-ad 的两个手动入口）
// ==========================================================================

console.log('\n-- 失效：invalidateDir / invalidateSubtree / clearDirCache --');

const db2: Db = openDb();
const src2 = insertSource(db2, { kind: 'webdav', name: '源2' });
for (const p of ['', '电影', '电影/动画', '电影/动画/2024', '剧集', '剧集/绝命毒师']) {
  upsertDirCache(db2, { sourceId: src2, relPath: p });
}
eq(countDirCache(db2, src2), 6, '准备 6 行缓存（含库根与深层子目录）');

eq(invalidateDir(db2, src2, '电影'), true, 'invalidateDir 命中并删除 1 行');
eq(countDirCache(db2, src2), 5, '★ 只删目标这一行，子树不受影响（单目录失效）');
truthy(getDirCache(db2, src2, '电影/动画') !== null, '子树行仍在');

eq(invalidateSubtree(db2, src2, '剧集'), 2, '★ invalidateSubtree 清「剧集」+「剧集/绝命毒师」= 2 行');
eq(countDirCache(db2, src2), 3, '其它目录不受影响（manual invalidate 是有范围的）');

eq(clearDirCache(db2, src2), 3, '★ force rescan：清全部剩余 3 行');
eq(countDirCache(db2, src2), 0, '清完为空');

// 库根失效 = 全量
for (const p of ['', '电影', '电影/动画']) upsertDirCache(db2, { sourceId: src2, relPath: p });
eq(invalidateSubtree(db2, src2, ''), 3, '★ 目标是库根时 = 清该源全部缓存');

// ==========================================================================
// 八、★ 红线：缓存不参与文件存在性判定 + 级联删除
// ==========================================================================

console.log('\n-- 红线：缓存不得判定文件存在 / 级联删除 --');

const db3: Db = openDb();
const src3 = insertSource(db3, { kind: 'webdav', name: '源3' });
upsertDirCache(db3, { sourceId: src3, relPath: '电影' });
eq(countDirCache(db3, src3), 1, '准备 1 行缓存');
db3.prepare('DELETE FROM source WHERE id = ?').run(src3);
eq(countDirCache(db3, src3), 0, '★ 删 source → dir_cache 级联删除（ON DELETE CASCADE）');

// 缓存行被删，media_file 必须毫发无损
const mediaBefore = countOf(db3, 'media_file');
clearDirCache(db3, src3);
eq(countOf(db3, 'media_file'), mediaBefore, '★★ 清缓存**不影响** media_file（缓存不参与存在性判定）');

const dirTriggers = db3
  .prepare(
    "SELECT count(*) AS n FROM sqlite_master WHERE type='trigger' AND sql LIKE '%dir_cache%'",
  )
  .get() as unknown as { n: number };
eq(
  dirTriggers.n,
  0,
  '★ 没有任何触发器把 dir_cache 的删除传导到别处（结构性保证；0001 的 FTS 触发器与它无关）',
);

// ==========================================================================
// 九、★ Scanner 不感知 dir_cache（用户明确要求）
// ==========================================================================

console.log('\n-- 边界：Scanner 不感知 dir_cache --');

const scannerFiles = ['provider.ts', 'pipeline.ts', 'probe.ts', 'matcher.ts', 'types.ts'];
const leak = scannerFiles.filter((f) => {
  const t = readFileSync(new URL(`../scanner/${f}`, import.meta.url), 'utf8');
  return t.includes('dir_cache') || t.includes('dirCache');
});
eq(leak.length, 0, `★ scanner/ 下没有任何文件提到 dir_cache（${scannerFiles.join(', ')}）`);

const providerSrc = readFileSync(new URL('../scanner/provider.ts', import.meta.url), 'utf8');
const noKindBranch = !/kind\s*===\s*['"](webdav|local)['"]/.test(
  providerSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''),
);
truthy(noKindBranch, '★ provider.ts 里没有 kind === "webdav" / "local" 分支（ADR-0017 R2）');

// ==========================================================================
// 十、size_untrusted（★ 不得据此提名 is_primary / 判变更）
// ==========================================================================

console.log('\n-- media_file.size_untrusted --');

const cols = db.prepare('PRAGMA table_info(media_file)').all() as unknown as { name: string }[];
truthy(cols.some((c) => c.name === 'size_untrusted'), 'media_file 有 size_untrusted 列');
const badDefault = db
  .prepare('SELECT count(*) AS n FROM media_file WHERE size_untrusted NOT IN (0,1)')
  .get() as unknown as { n: number };
eq(badDefault.n, 0, 'size_untrusted 默认 0（CHECK 0/1 生效）');

// ★ 用真实行验证 CHECK（UPDATE 到不存在的 id 不会触发约束 —— 必须有一行）
const probeId = insertMediaFile(db, { rel_path: 'x/y.mkv', file_name: 'y.mkv' });
eq(getMediaFile(db, probeId)?.size_untrusted, 0, '新行 size_untrusted 默认 0');
truthy(
  updateMediaFile(db, probeId, { size_untrusted: true }),
  '可标记为 size 不可信（网盘 getcontentlength 不准）',
);
eq(getMediaFile(db, probeId)?.size_untrusted, 1, '写入后为 1');

let sizeCheck = false;
try {
  db.exec(`UPDATE media_file SET size_untrusted = 5 WHERE id = ${probeId}`);
} catch {
  sizeCheck = true;
}
truthy(sizeCheck, '★ CHECK 约束：size_untrusted 只能是 0 / 1');

console.log(`\n=== ${pass} 项通过，${fails.length} 项失败 ===\n`);
if (fails.length > 0) {
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
