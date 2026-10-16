#!/usr/bin/env node
/**
 * MyCinema · S6-4 验收：dir_cache 接入扫描流程（`service/scan_service.ts`）
 *
 * ★ 端到端跑**本地 mock WebDAV 服务器**（Node 内置 `http`，零新依赖）。
 *   虚拟树靠改对象模拟"文件新增 / etag 变化"，**不碰真实文件系统**（D-020）。
 *
 * 覆盖（对应用户 2026-09-27 的开工要求）：
 *   1. ★ scanner/** 不感知 dir_cache（grep 断言）
 *   2. ★★ 根只有一份缓存（禁止 `''` 与 `'.'` 两份）
 *   3. ★ 默认 `trustDirEtag=0` 行为不变（PROPFIND 次数不增加）
 *   4. ★ 开启后 etag 未变 → 短路生效（请求数下降）
 *   5. ★ etag 变了 → **不短路**，新文件必须被扫到（★ 否则就是静默漏数据）
 *   6. ★ Q-ao：短路命中不刷新 `scanned_at`，只写 `cache_hit_at`
 *   7. ★ L0 指纹变 → 清缓存
 *   8. ★ ADR-0022：超限 `subtree_json = NULL` 且不短路
 *
 * 运行：
 *   node --experimental-strip-types --experimental-sqlite tools/scan_service_check.ts
 */

import { createServer } from 'node:http';
import type { Server, IncomingMessage, ServerResponse } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';

import { openDb, now } from '../repository/db.ts';
import { insertSource, insertLibrary } from '../repository/library.ts';
import {
  dirKey, listDirCache, countDirCache, getDirCache, upsertDirCache, readSubtree,
  setTrustDirEtag, trustDirEtag, clearDirCache, SUBTREE_JSON_MAX_BYTES,
  readRangeCapability, readRangeCheckedAt,
} from '../repository/dir_cache.ts';
import type { DirReplayEntry } from '../repository/types.ts';
import { WebDavProvider, LocalProvider, effectiveProbeMode } from '../scanner/provider.ts';
import { scanLibrary } from '../service/scan_service.ts';
import { listLibraryFiles } from '../repository/scan.ts';

let pass = 0;
const fails: string[] = [];
function ok(m: string): void { pass += 1; console.log(`  [PASS] ${m}`); }
function fail(m: string): void { fails.push(m); console.log(`  [FAIL] ${m}`); }
function eq(a: unknown, e: unknown, m: string): void {
  const x = JSON.stringify(a), y = JSON.stringify(e);
  if (x === y) ok(m); else fail(`${m}\n          期望 ${y}\n          实际 ${x}`);
}
function truthy(v: boolean, m: string): void { if (v) ok(m); else fail(m); }

// ==========================================================================
// 本地 mock WebDAV（★ 自带精简版：只服务本脚本需要的语义）
// ==========================================================================

interface N {
  name: string;
  dir?: N[];
  size?: number;
  etag?: string;
}

const TREE: N[] = [
  {
    name: '电影', etag: 'e-电影',
    dir: [
      { name: 'Dune.2021.mkv', size: 2048 },
      { name: 'Arrival.2016.mkv', size: 1024 },
    ],
  },
  {
    name: '剧集', etag: 'e-剧集',
    dir: [{ name: 'S01', etag: 'e-S01', dir: [{ name: 'ep01.mkv', size: 512 }] }],
  },
];

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 生成一个 response 块（目录带 `<collection/>` 与 etag） */
function resp(href: string, n: N): string {
  const isDir = n.dir !== undefined;
  return (
    `<d:response><d:href>${href}</d:href><d:propstat><d:prop>` +
    `<d:displayname>${esc(n.name)}</d:displayname>` +
    `<d:getcontentlength>${isDir ? '' : (n.size ?? 0)}</d:getcontentlength>` +
    `<d:getlastmodified>Mon, 01 Jan 2024 00:00:00 GMT</d:getlastmodified>` +
    (isDir ? `<d:getetag>${esc(n.etag ?? '')}</d:getetag>` : '') +
    `<d:resourcetype>${isDir ? '<d:collection/>' : ''}</d:resourcetype>` +
    `</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
  );
}

interface MockOpts { /** 让该目录一律 500（partial 用） */ badDir?: string }

async function startMock(opts: MockOpts = {}): Promise<{
  port: number;
  tree: N[];
  propfinds: () => number;
  resetPropfinds: () => void;
  /** ★ 改**库根**的 etag（用来验证"父目录 etag 变了 → 不短路"） */
  setRootEtag: (v: string) => void;
  close: () => Promise<void>;
}> {
  const tree: N[] = structuredClone(TREE);
  let n = 0;
  let rootEtag = 'e-root';

  const find = (parts: string[]): N | null => {
    let list = tree, node: N | null = null;
    for (const p of parts) {
      const hit = list.find((x) => x.name === p);
      if (!hit) return null;
      node = hit;
      list = hit.dir ?? [];
    }
    return node;
  };

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const parts = decodeURIComponent(url.pathname).split('/').filter((p) => p !== '');

    if (opts.badDir && parts.includes(opts.badDir)) {
      res.writeHead(500); res.end('boom'); return;
    }
    if (req.method !== 'PROPFIND') { res.writeHead(405); res.end(); return; }

    n += 1;
    const raw = req.headers.depth;
    const depth = (Array.isArray(raw) ? raw[0] : raw ?? '1').trim();

    const node = parts.length === 0 ? { name: '', dir: tree, etag: rootEtag } as N : find(parts);
    if (!node) { res.writeHead(404); res.end('nf'); return; }

    const prefix = '';
    const selfHref = `${prefix}/${parts.map(encodeURIComponent).join('/')}`;
    const items = [resp(selfHref, node)];
    if (depth !== '0') {
      for (const c of node.dir ?? []) {
        items.push(resp(`${selfHref.replace(/\/+$/, '')}/${encodeURIComponent(c.name)}`, c));
      }
    }
    res.writeHead(207, { 'Content-Type': 'application/xml' });
    res.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${items.join('')}</d:multistatus>`);
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        port, tree,
        propfinds: () => n,
        resetPropfinds: () => { n = 0; },
        setRootEtag: (v) => { rootEtag = v; },
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

// ==========================================================================

console.log('\n=== S6-4 验收：dir_cache 接入扫描流程 ===\n');

const mock = await startMock();
const base = `http://127.0.0.1:${mock.port}`;

try {
  // ---------------------------------------------------- 1. 默认 trust=0
  console.log('-- 1. 默认（trustDirEtag=0）：行为与 S6-3 一致 --');

  const db = openDb();
  const src = insertSource(db, { kind: 'webdav', name: '源', config: '{"driver":"115"}' });
  const lib = insertLibrary(db, { source_id: src, name: '库', root_path: '', content_kind: 'mixed' });
  const libRef = { id: lib, sourceId: src, rootPath: '' };

  const p1 = new WebDavProvider({ sourceId: src, libraryId: lib, baseUrl: base });
  eq(trustDirEtag(db, src), false, '★ Q-aa：trustDirEtag 默认 false');

  mock.resetPropfinds();
  const r1 = await scanLibrary({ db, provider: p1, library: libRef, fingerprint: 'fp-A' });
  const n1 = mock.propfinds();

  eq(r1.shortCircuit, false, '默认不启用短路');
  eq(r1.dirsReplayed, 0, '★ 默认零短路命中');
  eq(r1.fingerprint, 'first', 'L0 首扫：指纹 first');
  truthy(r1.outcome.scanned > 0, `首扫入库 ${r1.outcome.created} 个文件`);
  eq(r1.dirsCached, 4, `★ 写入 4 个目录缓存（根 + 电影 + 剧集 + 剧集/S01）实际 ${r1.dirsCached}`);
  // ★ 5 = 1 次根校验 Depth:0（S6-3 就有的）+ 4 个目录各 1 次 Depth:1
  //   ★★ 关键点：**没有**为每个目录多发短路用的 Depth:0
  //   ★ S6-5 起 +2：服务层在 runScan() 之前实测 Range 能力，需要挑一个真实文件当样本
  //     （根 Depth:1 全是目录 → 再下钻一层，共 2 次 PROPFIND）
  eq(
    n1, 7,
    `★★ 默认 PROPFIND = 1(根校验) + 4(目录) + 2(S6-5 Range 样本) = 7，实测 ${n1}`,
  );

  // ★★ 根只有一份缓存
  const rows = listDirCache(db, src);
  eq(rows.length, 4, '缓存 4 行');
  truthy(!rows.some((r) => r.rel_path === '.'), '★★ 不存在 "." 行（禁止 \'\' 与 \'.\' 两份缓存）');
  truthy(rows.some((r) => r.rel_path === ''), '★ 库根确实是 \'\'（dirKey 归一生效）');
  eq(dirKey('.'), '', 'dirKey(".") = ""');
  eq(dirKey(''), '', 'dirKey("") = ""');
  eq(dirKey('/电影/'), '电影', 'dirKey("/电影/") 去首尾斜杠');

  // ---------------------------------------------------- 2. 开 trust=1
  console.log('\n-- 2. 开启 trustDirEtag：etag 未变 → 短路 --');

  setTrustDirEtag(db, src, true);
  const p2 = new WebDavProvider({ sourceId: src, libraryId: lib, baseUrl: base });

  mock.resetPropfinds();
  const r2 = await scanLibrary({ db, provider: p2, library: libRef, fingerprint: 'fp-A' });
  const n2 = mock.propfinds();

  eq(r2.shortCircuit, true, '已启用短路');
  truthy(r2.dirsReplayed > 0, `★ 短路命中 ${r2.dirsReplayed} 个目录`);
  truthy(n2 < n1, `★★ 请求数下降：${n1} → ${n2}`);
  eq(r2.outcome.created, 0, '★ 短路回放的文件全部 unchanged（没有重复建行）');
  eq(listLibraryFiles(db, lib).length, 3, '★ 库内仍是 3 行（缓存没影响落库真相）');

  // ---------------------------------------------------- 3. Q-ao
  console.log('\n-- 3. Q-ao：命中不刷新 scanned_at，只写 cache_hit_at --');

  const rowRoot = getDirCache(db, src, '');
  truthy(rowRoot !== null, '根缓存行存在');
  truthy((rowRoot?.cache_hit_at ?? null) !== null, '★★ cache_hit_at 已写入（记录"复用"）');
  truthy(
    (rowRoot?.scanned_at ?? 0) <= (rowRoot?.cache_hit_at ?? 0),
    '★★★ scanned_at <= cache_hit_at —— 命中**没有**把 scanned_at 刷到更晚（缓存命中 ≠ 实际扫描）',
  );
  const hitBefore = rowRoot?.cache_hit_at ?? 0;

  // 再扫一轮（仍短路）→ cache_hit_at 前进，scanned_at 不动
  const r3 = await scanLibrary({ db, provider: p2, library: libRef, fingerprint: 'fp-A' });
  const rowRoot2 = getDirCache(db, src, '');
  eq(rowRoot2?.scanned_at, rowRoot?.scanned_at, '★★ 再命中一轮：scanned_at **纹丝不动**');
  truthy(
    (rowRoot2?.cache_hit_at ?? 0) >= hitBefore,
    'cache_hit_at 已前进（记录最近一次复用）',
  );
  truthy(r3.dirsReplayed > 0, '第三轮仍有短路命中');

  // ---------------------------------------------------- 4. etag 变 → 不短路
  console.log('\n-- 4. etag 变了 → **不短路**，新文件必须被扫到 --');

  // ★ 4a：先验证**固有风险** —— 只改子目录 etag（父/根未变）→ 根仍短路 → 新文件扫不到
  //
  //   ★★ 这不是 bug，是「信任目录 etag」必须承担的代价：
  //      短路是**目录级**的，根短路 = 跳过整棵树。若网关的目录 etag 不随子项变化
  //      （115 经 WebDAV 常见），就会出现"新增了电影但扫不到"。
  //      → 这正是 **Q-aa 把 trustDirEtag 默认设为 0** 的原因。
  const movies = mock.tree.find((x) => x.name === '电影')!;
  movies.dir = [...(movies.dir ?? []), { name: 'New.2026.mkv', size: 777 }];
  movies.etag = 'e-电影-CHANGED'; // 只改子目录

  mock.resetPropfinds();
  const r4a = await scanLibrary({ db, provider: p2, library: libRef, fingerprint: 'fp-A' });
  eq(
    listLibraryFiles(db, lib).length, 3,
    '★ 固有风险已被断言锁死：父 etag 未变 → 新文件**扫不到**（所以 trustDirEtag 默认 0）',
  );
  truthy(r4a.dirsReplayed > 0, '4a 仍然短路（根 etag 没变）');

  // ★ 4b：改**根** etag → 不短路 → 整棵树重新下钻 → 新文件被扫到
  mock.setRootEtag('e-root-CHANGED');
  mock.resetPropfinds();
  const r4 = await scanLibrary({ db, provider: p2, library: libRef, fingerprint: 'fp-A' });
  const n4 = mock.propfinds();

  truthy(n4 > n2, `★★ 根 etag 变了 → 重新下钻（请求数 ${n2} → ${n4}）`);
  truthy(
    r4.outcome.scanned >= 4,
    `★★★ 新增的文件**被扫到了**（scanned=${r4.outcome.scanned}）—— 否则就是静默漏数据`,
  );
  eq(listLibraryFiles(db, lib).length, 4, '★ 库内 4 行（新文件已入库）');

  // ---------------------------------------------------- 5. L0 指纹变
  console.log('\n-- 5. L0：指纹变了 → 清缓存 --');

  const before = countDirCache(db, src);
  const r5 = await scanLibrary({ db, provider: p2, library: libRef, fingerprint: 'fp-B' });
  eq(r5.fingerprint, 'changed', '★ 指纹比对 = changed');
  truthy(before > 0, `清之前有 ${before} 行缓存`);
  eq(countDirCache(db, src), 4, '★ 清缓存后本轮重新写回 4 行（旧缓存已作废）');

  // ------------------------------------- 7. S6-5：Range 能力实测 + 有效档位
  console.log('\n-- 7. S6-5：服务层实测 Range 能力 + effectiveProbeMode 接线 --');

  const db3 = openDb();
  const s3 = insertSource(db3, { kind: 'webdav', name: 'S6-5 源' });
  const lib3 = insertLibrary(db3, {
    source_id: s3, name: '库3', root_path: '', content_kind: 'mixed',
  });
  const libRef3 = { id: lib3, sourceId: s3, rootPath: '' };
  const p3 = new WebDavProvider({ sourceId: s3, libraryId: lib3, baseUrl: base });

  const r6 = await scanLibrary({ db: db3, provider: p3, library: libRef3 });
  eq(
    r6.rangeCapability, 'unknown',
    '★ 本 mock 不支持 GET（405）→ 实测 unknown（**不是** unsupported：探测本身没成功，下轮可再测）',
  );
  eq(
    r6.probeMode, 'metadata_only',
    '★★ 有效档位生效：header_only ∩ unknown → metadata_only（0 字节探测，绝不退化成 full）',
  );
  eq(
    effectiveProbeMode(p3), r6.probeMode,
    '★ scanLibrary 返回的档位 = effectiveProbeMode(provider)（**接入点在服务层**）',
  );
  eq(readRangeCapability(db3, s3), 'unknown', '★ Q-aj：实测结论同步进展示列');
  truthy(readRangeCheckedAt(db3, s3) !== null, '★ range_checked_at 已写（展示"实测于 …"）');

  const r7 = await scanLibrary({ db: db3, provider: p3, library: libRef3, detectRange: false });
  eq(r7.rangeCapability, null, '★ detectRange:false → 本轮不实测（可关闭，不强行发请求）');

  const lp = new LocalProvider({ sourceId: s3, libraryId: lib3 });
  truthy(
    !('detectRange' in lp),
    '★★ 本地源**没有**能力检测入口 → 服务层自动跳过（不会为本地盘白花网络请求）',
  );

  // ★ 静态契约：接线位置（用户 2026-09-27 核对项）
  const svcSrc = readFileSync(new URL('../service/scan_service.ts', import.meta.url), 'utf8');
  const pipeSrc = readFileSync(new URL('../scanner/pipeline.ts', import.meta.url), 'utf8');
  truthy(
    /effectiveProbeMode\(/.test(svcSrc),
    '★★ 核对项 1：`effectiveProbeMode()` 的调用点在 service/scan_service.ts（**不在 Provider 里**）',
  );
  truthy(
    /opts\.probeMode\s*\?\?/.test(pipeSrc),
    '★★ 核对项 1：pipeline 优先用服务层注入的档位，缺省才退回 provider.probeMode()',
  );
  truthy(
    !/detectRange/.test(pipeSrc),
    '★★ 核对项 2：pipeline **不**调用 detectRange（能力检测的唯一调用者是服务层）',
  );
  truthy(
    /probeMode/.test(JSON.stringify(Object.keys(r6))),
    '★ ScanServiceResult 暴露 probeMode（调用方能看见本轮实际生效的档位）',
  );
} finally {
  await mock.close();
}

// ---------------------------------------------------- 6. ADR-0022 上限
console.log('\n-- 6. ADR-0022：subtree_json 上限与自动退化 --');

{
  const db2 = openDb();
  const s2 = insertSource(db2, { kind: 'webdav', name: '大目录' });

  eq(SUBTREE_JSON_MAX_BYTES, 256 * 1024, '★ 常量存在且 = 256KB（不是注释里的建议值）');

  // 正常的：小子树
  upsertDirCache(db2, {
    sourceId: s2, relPath: '小', etag: 'e1',
    subtree: [
      { relPath: '小/a.mkv', fileName: 'a.mkv', ext: 'mkv', sizeBytes: 1, mtimeSec: null, depth: 1, suspects: [] },
    ],
  });
  const small = getDirCache(db2, s2, '小');
  truthy((small?.subtree_json ?? null) !== null, '★ 未超限 → subtree_json 正常写入');
  eq(readSubtree(db2, s2, '小').length, 1, '回放能读到 1 条');

  // ★ 超限：构造一个大条目集合
  const big: DirReplayEntry[] = [];
  for (let i = 0; i < 3000; i += 1) {
    big.push({
      relPath: `大/某个很长很长的中文目录名-${i}.mkv`,
      fileName: `某个很长很长的中文目录名-${i}.mkv`,
      ext: 'mkv', sizeBytes: 123456789, mtimeSec: 1700000000, depth: 1, suspects: [],
    });
  }
  upsertDirCache(db2, {
    sourceId: s2, relPath: '大', etag: 'e2', subtree: big,
    childCount: big.length, videoCount: big.length,
  });
  const rowBig = getDirCache(db2, s2, '大');
  eq(rowBig?.subtree_json, null, '★★ 超限 → subtree_json = **NULL**（不是截断！）');
  eq(rowBig?.video_count, 3000, '★ 摘要照写（video_count 保留 → UI 能看出"有 count 但没回放"）');
  eq(readSubtree(db2, s2, '大').length, 0, '★★ 回放读到 0 条 → dirSnapshot 返回 undefined → **不短路**（退化为重新枚举）');

  // 验证字节数确实超了（防止常量被改大后断言失效）
  const json = JSON.stringify(big);
  truthy(
    new TextEncoder().encode(json).length > SUBTREE_JSON_MAX_BYTES,
    `构造的数据确实超限（${new TextEncoder().encode(json).length} > ${SUBTREE_JSON_MAX_BYTES}）`,
  );
}

// ---------------------------------------------------- 7. 契约 grep
console.log('\n-- 7. 契约：Scanner 不感知 dir_cache --');

{
  const files = readdirSync(new URL('../scanner/', import.meta.url)).filter((f) => f.endsWith('.ts'));
  const leak = files.filter((f) => {
    const t = readFileSync(new URL(`../scanner/${f}`, import.meta.url), 'utf8');
    return /dir_cache|DirCache|SUBTREE_JSON_MAX_BYTES/.test(t);
  });
  eq(leak.length, 0, `★★ scanner/ 下没有任何文件提到 dir_cache（检查了 ${files.length} 个文件）`);

  // ★ service 层必须**不**在 scanner 目录下
  const svc = readFileSync(new URL('../service/scan_service.ts', import.meta.url), 'utf8');
  truthy(/from '\.\.\/repository\/dir_cache\.ts'/.test(svc), '★ 缓存读写只在 service 层');
  truthy(
    /dirKey\(/.test(svc),
    '★ service 层使用 dirKey() 归一（禁止 \'\' 与 \'.\' 两份缓存）',
  );

  // ★ pipeline 不得使用 dirOf() 去写缓存（它服务于 Matcher，与 dir_cache 无关）
  const pipe = readFileSync(new URL('../scanner/pipeline.ts', import.meta.url), 'utf8');
  truthy(
    !/dir_cache|upsertDirCache/.test(pipe),
    '★ pipeline.ts 不碰缓存',
  );
}

console.log(`\n=== ${pass} 项通过，${fails.length} 项失败 ===\n`);
if (fails.length > 0) {
  for (const f of fails) console.log(`  · ${f}`);
  process.exitCode = 1;
}
