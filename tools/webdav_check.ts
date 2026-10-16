/**
 * S6-3 验收 · WebDavProvider（list / stat + 错误分类 + partial）
 *
 * 用 **Node 内置 http** 起一个本地 WebDAV mock（零新依赖），覆盖设计 §3.1 / §3.2 /
 * §3.6 与 §8.1 的契约类断言：
 *   1  RawEntry 与 LocalProvider 同形状
 *   2  runScan() 里没有 kind 分支（grep）
 *   3  根 404 → SourceUnreachableError，且零 missing 标记
 *   4  401 → SourceUnreachableError + 提示含"认证"
 *   5  单目录 PROPFIND 失败 → partial=true，其它目录照常入库
 *   6  stat：命中 / 404 → null
 *   7  Range 能力：支持 → effectiveProbeMode = header_only
 *   7b Range 能力：不支持 → metadata_only（0 字节）
 *   8  115 只是 driver 字符串，不改变请求逻辑（人工复核 + grep）
 *
 * 运行：
 *   node --experimental-strip-types --experimental-sqlite tools/webdav_check.ts
 *
 * ★ ADR-0020 零删除：本脚本只起本地 HTTP 服务 + 内存库，不建/不删任何文件。
 */

import { createServer } from 'node:http';
import type { Server, IncomingMessage, ServerResponse } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from '../repository/db.ts';
import type { Db } from '../repository/db.ts';
import { insertSource, insertLibrary } from '../repository/library.ts';
import {
  WebDavProvider, LocalProvider, effectiveProbeMode, extOf, REMOTE_PROBE_BYTES,
} from '../scanner/provider.ts';
import { runScan } from '../scanner/pipeline.ts';
import { probeRemoteHead } from '../scanner/probe.ts';
import { SourceUnreachableError } from '../scanner/types.ts';
import { propfind, parseMultistatus } from '../scanner/webdav.ts';
import { listLibraryFiles } from '../repository/scan.ts';
import { readRangeCapability, readRangeCheckedAt, writeRangeCapability } from '../repository/dir_cache.ts';

let pass = 0;
const fails: string[] = [];

function ok(msg: string): void { pass += 1; console.log(`  [PASS] ${msg}`); }
function fail(msg: string): void { fails.push(msg); console.log(`  [FAIL] ${msg}`); }
function eq(a: unknown, b: unknown, msg: string): void {
  if (a === b) ok(msg); else fail(`${msg} —— 期望 ${JSON.stringify(b)}，实际 ${JSON.stringify(a)}`);
}
function truthy(v: boolean, msg: string): void { if (v) ok(msg); else fail(msg); }

/** 库里 missing_since 非空的行数 */
function countMissing(db: Db, libraryId: number): number {
  const row = db
    .prepare('SELECT count(*) AS n FROM media_file WHERE library_id = ? AND missing_since IS NOT NULL')
    .get(libraryId) as unknown as { n: number };
  return row.n;
}

// ==========================================================================
// Mock WebDAV 服务器
// ==========================================================================

interface Node {
  name: string;
  dir?: Node[];
  size?: number;
}

/** 虚拟目录树 */
const TREE: Node[] = [
  { name: '电影', dir: [
    { name: 'Interstellar.2014.mkv', size: 1024 },
    { name: 'Dune.2021.mkv', size: 2048 },
    { name: 'poster.jpg', size: 10 },
    // ★ S6-5（Q-ae）：`.strm` 是媒体**入口**（文本文件，内容是一个 URL）——
    //   要能被枚举到，但**不探测、不解析内容**
    { name: 'Avatar.2009.2160p.strm', size: 64 },
    { name: 'Subtitles', dir: [{ name: 'x.srt', size: 5 }] },
  ] },
  { name: '剧集', dir: [
    { name: 'S01', dir: [{ name: 'E01.mkv', size: 100 }, { name: 'E02.mkv', size: 200 }] },
  ] },
  { name: '坏目录', dir: [] },            // ★ PROPFIND 一律 500
  { name: 'System Volume Information', dir: [{ name: 'junk.mkv', size: 1 }] },
];

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function propfindXml(basePath: string, node: Node, depth: number): string {
  const self = responseXml(basePath, node);
  if (depth === 0 || !node.dir) return multistatus([self]);
  const prefix = basePath.replace(/\/+$/, '');   // ★ 避免拼出 '//name'（会被当成主机名）
  const children = node.dir.map((c) => responseXml(`${prefix}/${c.name}`, c));
  return multistatus([self, ...children]);
}

function responseXml(href: string, node: Node): string {
  const isDir = node.dir !== undefined;
  const type = isDir ? '<d:collection/>' : '';
  const len = isDir ? '' : `<d:getcontentlength>${node.size ?? 0}</d:getcontentlength>`;
  return `<d:response>` +
    `<d:href>${xmlEscape(href)}</d:href>` +
    `<d:propstat><d:prop>` +
    `<d:displayname>${xmlEscape(node.name)}</d:displayname>` +
    `<d:resourcetype>${type}</d:resourcetype>` +
    `${len}` +
    `<d:getlastmodified>Mon, 01 Jan 2024 00:00:00 GMT</d:getlastmodified>` +
    `<d:getetag>"etag-${xmlEscape(node.name)}"</d:getetag>` +
    `</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>` +
    `</d:response>`;
}

function multistatus(items: string[]): string {
  return `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${items.join('')}</d:multistatus>`;
}

interface MockOptions {
  /** 401 模式：任何请求都要认证，且认证永远失败 */
  authRequired?: boolean;
  /** 根路径不存在（404 模式） */
  rootMissing?: boolean;
  /** 是否支持 Range */
  range?: boolean;
  /** 是否让「坏目录」返回 500（用于 partial 测试） */
  badDir?: boolean;
}

function startMock(
  opts: MockOptions = {},
): Promise<{
  port: number;
  tree: Node[];
  lastDepth: () => string | undefined;
  /** ★ S6-5：本轮收到的 Range 规格列表 */
  seenRanges: () => string[];
  close: () => Promise<void>;
}> {
  // 每个实例一份树 —— 测试要能"删掉"某个文件来模拟文件消失（★ 不碰真实文件系统）
  const tree: Node[] = structuredClone(TREE);
  const find = (parts: string[]): Node | null => {
    let list = tree;
    let node: Node | null = null;
    for (const p of parts) {
      const hit = list.find((n) => n.name === p);
      if (!hit) return null;
      node = hit;
      list = hit.dir ?? [];
    }
    return node;
  };

  /** 服务端实际收到的 Depth 头序列（★ 用来证明调用方**无法覆盖** Depth） */
  const seenDepth: string[] = [];
  /** ★ S6-5：服务端实际收到的 `Range: bytes=…` 序列（用来证明"读了多少字节"） */
  const seenRanges: string[] = [];

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://x');
    // ★ 客户端把每段都 encodeURIComponent 了，服务端必须解码后才能对上中文目录名
    const parts = decodeURIComponent(url.pathname).split('/').filter((p) => p !== '');

    if (opts.authRequired) {
      const h = req.headers.authorization ?? '';
      if (!h.startsWith('Basic ')) {
        res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="dav"' });
        res.end('no auth');
        return;
      }
    }
    if (opts.rootMissing) {
      res.writeHead(404); res.end('not found'); return;
    }

    // ★ 坏目录：一律 500（只在 badDir 模式开启）
    if (opts.badDir && parts.includes('坏目录')) {
      res.writeHead(500); res.end('boom'); return;
    }

    if (req.method === 'PROPFIND') {
      const node = parts.length === 0
        ? { name: '', dir: tree, size: 0 } as Node
        : find(parts);
      if (!node) { res.writeHead(404); res.end('nf'); return; }
      const rawDepth = req.headers.depth;
      const depth = (Array.isArray(rawDepth) ? rawDepth[0] : rawDepth ?? '1').trim();
      seenDepth.push(depth);
      const body = propfindXml(`/${parts.join('/')}`, node, depth === '0' ? 0 : 1);
      res.writeHead(207, { 'Content-Type': 'application/xml' });
      res.end(body);
      return;
    }

    if (req.method === 'GET') {
      const node = parts.length === 0 ? null : find(parts);
      if (!node || node.dir) { res.writeHead(404); res.end('nf'); return; }
      const data = Buffer.alloc(node.size ?? 0, 7);
      // ★ S6-5：mock 真正**按 Range 返回切片**（原来只回 1 字节，测不出读了多少）
      if (opts.range && (req.headers.range ?? '').startsWith('bytes=')) {
        const spec = String(req.headers.range).slice('bytes='.length);
        seenRanges.push(`${decodeURIComponent(url.pathname)}|${spec}`);
        const [a, b] = spec.split('-');
        const from = Number(a);
        const to = b === '' || b === undefined ? data.length - 1 : Math.min(Number(b), data.length - 1);
        if (Number.isNaN(from) || from > data.length - 1) {
          res.writeHead(416, { 'Content-Range': `bytes */${data.length}` });
          res.end();
          return;
        }
        const slice = data.subarray(from, to + 1);
        res.writeHead(206, {
          'Content-Range': `bytes ${from}-${to}/${data.length}`,
          'Content-Length': String(slice.length),
        });
        res.end(slice);
        return;
      }
      res.writeHead(200, { 'Content-Length': String(data.length) });
      res.end(data);
      return;
    }

    res.writeHead(405); res.end();
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        port,
        tree,
        /** 服务端实际收到的最后一个 Depth 头 */
        lastDepth: () => seenDepth[seenDepth.length - 1],
        /** ★ S6-5：服务端收到的 Range 请求序列 */
        seenRanges: () => [...seenRanges],
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

// ==========================================================================

console.log('\n=== S6-3 验收：WebDavProvider（list / stat / 错误分类 / partial）===\n');

const mock = await startMock({ range: true });
const base = `http://127.0.0.1:${mock.port}`;

try {
  // ---------------------------------------------------------------- 1. list
  console.log('-- list：递归枚举 --');

  const p = new WebDavProvider({ sourceId: 1, libraryId: 1, baseUrl: base });
  const entries = await p.list('');

  const paths = entries.map((e) => e.relPath).sort();
  eq(entries.length, 5, '★ 枚举到 5 个媒体入口（4 视频 + 1 个 `.strm`；非视频与系统目录已跳过）');
  truthy(paths.includes('电影/Interstellar.2014.mkv'), '电影/Interstellar.2014.mkv');
  truthy(paths.includes('电影/Dune.2021.mkv'), '电影/Dune.2021.mkv');
  truthy(
    paths.includes('电影/Avatar.2009.2160p.strm'),
    '★★ Q-ae：`.strm` 被枚举为媒体入口（不识别 = 用户的云盘库完全看不见）',
  );
  truthy(paths.includes('剧集/S01/E01.mkv'), '★ 递归到 3 层（剧集/S01/E01.mkv）');
  truthy(paths.includes('剧集/S01/E02.mkv'), '剧集/S01/E02.mkv');
  truthy(
    !entries.some((e) => e.relPath.includes('poster.jpg')),
    '非视频文件被过滤（poster.jpg）',
  );
  truthy(
    !entries.some((e) => e.relPath.includes('System Volume Information')),
    '★ 系统目录被跳过（与 LocalProvider 一致）',
  );

  // RawEntry 与 LocalProvider 同形状（★ 形状一致是"Scanner 不关心来源"的兑现）
  const RAW_ENTRY_KEYS = [
    'sourceId', 'libraryId', 'rootPath', 'relPath', 'fileName', 'ext',
    'sizeBytes', 'mtimeSec', 'depth', 'suspects',
  ].sort();
  const davKeys = Object.keys(entries[0] ?? {}).sort();
  eq(davKeys.join(','), RAW_ENTRY_KEYS.join(','), '★ RawEntry 字段集合与 LocalProvider 完全一致');
  truthy(
    entries.every((e) => !e.relPath.includes('\\')),
    '★ relPath 统一用 / 分隔（幂等锚点的一半）',
  );
  eq(extOf('a.MKV'), 'mkv', '扩展名统一小写');
  truthy(
    entries.some((e) => e.sizeBytes === 2048),
    'sizeBytes 来自 getcontentlength',
  );
  eq(p.lastListPartial(), false, '本轮无失败目录 → partial = false');

  // ---------------------------------------------------------------- 2. stat
  console.log('\n-- stat --');

  const st = await p.stat('', '电影/Dune.2021.mkv');
  eq(st?.sizeBytes, 2048, '★ stat 拿到 size');
  truthy(typeof st?.mtimeSec === 'number', 'stat 拿到 mtime（getlastmodified 已解析）');
  eq((await p.stat('', '不存在.mkv')), null, '★ stat 文件不存在 → null（不抛 —— 单文件缺失 ≠ 源离线）');

  /** 协议层源码（用于"禁止 115 私有 API"之类的静态断言） */
const davSrc = readFileSync(new URL('../scanner/webdav.ts', import.meta.url), 'utf8');

// ---------------------------------------------------------------- 3. Range
  console.log('\n-- Range 能力（★ 决定探测档位）--');

  eq(p.supportsRange(), false, '★ 未探测前 supportsRange = false（宁可少读）');
  eq(p.rangeCapability(), 'unknown', '★★ 未探测前 rangeCapability = unknown（三态，**不是** unsupported）');
  eq(effectiveProbeMode(p), 'metadata_only', '★ 未探测 → header_only 降级为 metadata_only（0 字节）');

  const detected = await p.detectRange('', '电影/Dune.2021.mkv');
  eq(detected, 'supported', '★ mock 支持 Range → detectRange = supported');
  eq(p.rangeCapability(), 'supported', '探测后 rangeCapability = supported');
  eq(p.supportsRange(), true, '探测后 supportsRange = true（布尔视图不变，不破坏既有调用方）');
  eq(effectiveProbeMode(p), 'header_only', '★ 支持 Range → 有效档位回到 header_only');

  const noRange = await startMock({ range: false });
  try {
    const p2 = new WebDavProvider({ sourceId: 2, libraryId: 2, baseUrl: `http://127.0.0.1:${noRange.port}` });
    eq(await p2.detectRange('', '电影/Dune.2021.mkv'), 'unsupported', '★ 不支持 Range → unsupported（200 忽略 Range）');
    eq(p2.supportsRange(), false, '不支持时 supportsRange 仍为 false');
    eq(p2.rangeCapability(), 'unsupported', '三态区分开了：这里是 unsupported，**不是** unknown');
    eq(effectiveProbeMode(p2), 'metadata_only', '★★ 不支持 Range → metadata_only（绝不退化为 full）');
  } finally {
    await noRange.close();
  }

  // ★★ Q-al：探测**本身**失败（连不上）→ 保持 unknown，可重试，**不是** unsupported
  const dead = new WebDavProvider({
    sourceId: 9, libraryId: 9, baseUrl: 'http://127.0.0.1:1', timeoutMs: 2000,
  });
  eq(await dead.detectRange('', 'a.mkv'), 'unknown', '★★ 探测失败 ≠ 不支持 → 保持 unknown（下轮可再测）');
  eq(dead.rangeCapability(), 'unknown', '网络失败后仍是 unknown（二态会把这条永久压成 false）');
  eq(dead.supportsRange(), false, '布尔视图仍 false（宁可少读）');

  // ★★ discardBody：探测**绝不**把响应体读进内存
  //    服务端忽略 Range 会回 200 + 整个文件，读了就是下载 60GB（设计 §4.1 明令禁止）
  eq(
    /discardBody:\s*true/.test(davSrc),
    true,
    '★★ detectRangeSupport 用 discardBody:true（忽略 Range 的服务端不会把整个文件灌进来）',
  );

  // ★★ Q-aj = **C：内存为主 + 落库仅展示**
  const dbR = openDb();
  const sR = insertSource(dbR, { kind: 'webdav', name: '展示用源' });
  eq(readRangeCapability(dbR, sR), 'unknown', '★ 默认 unknown（从未实测）');
  eq(readRangeCheckedAt(dbR, sR), null, '未实测 → range_checked_at = null');
  writeRangeCapability(dbR, sR, 'supported');
  eq(readRangeCapability(dbR, sR), 'supported', '★ 服务层写回本轮实测结论（供展示）');
  truthy(
    typeof readRangeCheckedAt(dbR, sR) === 'number',
    '写入后 range_checked_at 有值（展示新鲜度："实测于 …"）',
  );

  // ★★★ 落库值**绝不参与判定**：库里写着 supported，Provider 没测过就仍报 unknown
  const pStale = new WebDavProvider({
    sourceId: sR, libraryId: 0, baseUrl: 'http://127.0.0.1:1', timeoutMs: 2000,
  });
  eq(
    pStale.rangeCapability(), 'unknown',
    '★★★ 库里是 supported，Provider 仍报 unknown —— 判定只看**当轮实测**，陈旧值不参与（Q-aj C）',
  );
  eq(pStale.supportsRange(), false, '布尔视图同步为 false（宁可少读）');
  eq(effectiveProbeMode(pStale), 'metadata_only', '★ 陈旧缓存不会让档位被错误抬升');

  // ------------------------------------------------------- 4. 根不可达 / 401
  console.log('\n-- 错误分类：源不可达 --');

  const missing = await startMock({ rootMissing: true });
  try {
    const p3 = new WebDavProvider({ sourceId: 3, libraryId: 3, baseUrl: `http://127.0.0.1:${missing.port}` });
    let unreachable = false;
    let msg = '';
    try { await p3.list(''); } catch (err) {
      unreachable = err instanceof SourceUnreachableError;
      msg = (err as Error).message;
    }
    truthy(unreachable, '★★ 根 404 → 抛 SourceUnreachableError（不是返回空数组）');
    truthy(msg.includes('路径不存在'), `错误信息可读：${msg}`);
  } finally {
    await missing.close();
  }

  const authMock = await startMock({ authRequired: true });
  try {
    const p4 = new WebDavProvider({
      sourceId: 4, libraryId: 4, baseUrl: `http://127.0.0.1:${authMock.port}`, driver: '115',
    });
    let unreachable = false;
    let msg = '';
    try { await p4.list(''); } catch (err) {
      unreachable = err instanceof SourceUnreachableError;
      msg = (err as Error).message;
    }
    truthy(unreachable, '★★ 401 → 抛 SourceUnreachableError');
    truthy(msg.includes('认证'), `★ 错误信息含"认证"（写进 last_error 的那句）：${msg}`);
    truthy(msg.includes('115'), '★ driver=115 只出现在错误提示里（日志用途）');
    eq(p4.maxConcurrency(), 2, '★ driver=115 → 并发压到 2（更保守的默认档位）');
  } finally {
    await authMock.close();
  }

  // ------------------------------------------------------------- 5. partial
  console.log('\n-- partial：单目录失败不中断 --');

  const badMock = await startMock({ range: true, badDir: true });
  try {
    const p5 = new WebDavProvider({ sourceId: 5, libraryId: 5, baseUrl: `http://127.0.0.1:${badMock.port}` });
    const entries5 = await p5.list('');
    eq(p5.lastListPartial(), true, '★ 有目录枚举失败 → partial = true');
    truthy(
      p5.failedPaths().some((x) => x.includes('坏目录')),
      `★ 失败目录被记录：${[...p5.failedPaths()].join(', ')}`,
    );
    truthy(
      entries5.some((e) => e.relPath.startsWith('电影/')),
      '★ 其它目录照常入库（一颗老鼠屎不毁掉整轮）',
    );

    // ★★ 最关键的一条：partial 时零 missing 标记
    const db = openDb();
    const src = insertSource(db, { kind: 'webdav', name: '115', config: '{"driver":"115"}' });
    const lib = insertLibrary(db, { source_id: src, name: '库', root_path: '', content_kind: 'mixed' });
    const p6 = new WebDavProvider({ sourceId: src, libraryId: lib, baseUrl: `http://127.0.0.1:${badMock.port}` });

    const scan1 = await runScan({
      db, provider: p6, library: { id: lib, sourceId: src, rootPath: '' },
    });
    truthy(scan1.scanned > 0, `扫描入库 ${scan1.created} 行`);
    eq(countMissing(db, lib), 0, '★ 首扫：0 条 missing');

    // ★ 让一个文件"消失"（改动 mock 的虚拟树，不碰文件系统）
    const movies = badMock.tree.find((n) => n.name === '电影')!;
    movies.dir = (movies.dir ?? []).filter((f) => f.name !== 'Dune.2021.mkv');

    const scan2 = await runScan({
      db, provider: p6, library: { id: lib, sourceId: src, rootPath: '' },
    });
    eq(p6.lastListPartial(), true, '本轮 partial 仍为 true（坏目录一直失败）');
    eq(scan2.missing, 0, '★★★ 文件确实消失了 + partial=true → **一条 missing 都没标**（设计 §2.4）');
    // ★ Q-ai：必须暴露"跳过判定"这件事，否则 UI 只看到 missing=0 以为一切正常
    eq(scan2.partial, true, '★★ partial 时 ScanOutcome.partial = true（区分"没缺失"与"根本没判"）');
    truthy(
      (scan2.failedDirs ?? []).some((d) => d.includes('坏目录')),
      `★ failedDirs 带上没扫到的目录：${(scan2.failedDirs ?? []).join(', ')}`,
    );
    eq(countMissing(db, lib), 0, '★★ 库里 zero missing（源抖动 ≠ 文件丢失）');
    truthy(listLibraryFiles(db, lib).length > 0, '库内原有行都还在（没被误删）');

    // ★ 对照实验：枚举**完整**时，闸门必须打开（消失的文件要被标 missing）
    const goodMock = await startMock({ range: true });
    try {
      const db2 = openDb();
      const src2 = insertSource(db2, { kind: 'webdav', name: '好源' });
      const lib2 = insertLibrary(db2, { source_id: src2, name: '库2', root_path: '', content_kind: 'mixed' });
      const p7 = new WebDavProvider({
        sourceId: src2, libraryId: lib2, baseUrl: `http://127.0.0.1:${goodMock.port}`,
      });
      await runScan({ db: db2, provider: p7, library: { id: lib2, sourceId: src2, rootPath: '' } });
      eq(p7.lastListPartial(), false, '对照：无失败目录 → partial = false');
      const m2 = goodMock.tree.find((n) => n.name === '电影')!;
      m2.dir = (m2.dir ?? []).filter((f) => f.name !== 'Dune.2021.mkv');
      const scanB = await runScan({
        db: db2, provider: p7, library: { id: lib2, sourceId: src2, rootPath: '' },
      });
      eq(scanB.missing, 1, '★★ 对照：枚举完整时，消失的文件**正常被标 missing**（闸门没被误关）');
      eq(scanB.partial, false, '★ 对照：枚举完整时 partial = false');
      truthy(
        (scanB.failedDirs ?? []).length === 0,
        '对照：failedDirs 为空（无失败目录）',
      );
    } finally {
      await goodMock.close();
    }
  } finally {
    await badMock.close();
  }

  // ------------------------------------------------- 6. Q-ag：XML 解析收严
  console.log('\n-- Q-ag：207 解析（非 2xx 子响应 / resourcetype）--');

  // ★ 服务端可以对"读不到的子项"返回 404，却仍把它列在 multistatus 里。
  //   不过滤 → 这些**根本不存在的资源会被当成正常文件入库**（静默产生错误数据）。
  const mixedXml = multistatus([
    `<d:response><d:href>/dav/ok.mkv</d:href>` +
      `<d:propstat><d:prop><d:getcontentlength>100</d:getcontentlength></d:prop>` +
      `<d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`,
    `<d:response><d:href>/dav/gone.mkv</d:href>` +
      `<d:propstat><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat></d:response>`,
    // 无 status（老服务端省略）→ 视为成功
    `<d:response><d:href>/dav/quiet.mkv</d:href>` +
      `<d:prop><d:getcontentlength>300</d:getcontentlength></d:prop></d:response>`,
    // 多 propstat：一个 404（部分属性拿不到）+ 一个 200（资源存在）→ 算成功
    `<d:response><d:href>/dav/partial.mkv</d:href>` +
      `<d:propstat><d:prop><d:getetag>"t"</d:getetag></d:prop>` +
      `<d:status>HTTP/1.1 404 Not Found</d:status></d:propstat>` +
      `<d:propstat><d:prop><d:getcontentlength>400</d:getcontentlength></d:prop>` +
      `<d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`,
  ]);
  const mixed = parseMultistatus(mixedXml, 'http://h/dav');
  eq(mixed.length, 3, '★★ 404 的子响应被过滤（不然不存在的资源会被当正常文件入库）');
  truthy(
    !mixed.some((r) => r.displayName === 'gone.mkv'),
    '★ gone.mkv 不在结果里',
  );
  truthy(
    mixed.some((r) => r.displayName === 'quiet.mkv'),
    '★ 无 status 的子响应视为成功（老服务端兼容）',
  );
  truthy(
    mixed.some((r) => r.displayName === 'partial.mkv'),
    '★ 多 propstat 时只要有一个 2xx 就算成功（部分属性拿不到 ≠ 资源不存在）',
  );

  // ★ collection 判定限定在 resourcetype 之内
  const dirXml = multistatus([
    `<d:response><d:href>/dav/dir</d:href>` +
      `<d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop>` +
      `<d:status>HTTP/1.1 200 OK</d:status></d:response>`,
    `<d:response><d:href>/dav/f.mkv</d:href>` +
      `<d:prop><d:resourcetype/><d:getcontentlength>9</d:getcontentlength></d:prop>` +
      `<d:status>HTTP/1.1 200 OK</d:status></d:response>`,
    // ★ displayname 里含 "collection" 字样 —— 宽松判定会把它误判成目录
    `<d:response><d:href>/dav/collection.mkv</d:href>` +
      `<d:prop><d:displayname>collection.mkv</d:displayname><d:resourcetype/>` +
      `<d:getcontentlength>9</d:getcontentlength></d:prop>` +
      `<d:status>HTTP/1.1 200 OK</d:status></d:response>`,
  ]);
  const dirs = parseMultistatus(dirXml, 'http://h/dav');
  eq(dirs.filter((r) => r.isDirectory).length, 1, '★★ 只有 resourcetype 里带 collection 的才是目录');
  eq(dirs.find((r) => r.displayName === 'dir')?.isDirectory, true, 'resourcetype/collection → 目录');
  eq(dirs.find((r) => r.displayName === 'f.mkv')?.isDirectory, false, 'resourcetype 空 → 文件');
  eq(
    dirs.find((r) => r.displayName === 'collection.mkv')?.isDirectory, false,
    '★★ 名字里带 collection **不是**目录（宽松判定会误判 → 漏扫/误递归）',
  );

  // ------------------------------------------------- 7. Q-ah：Depth 限制
  console.log('\n-- Q-ah：Depth 禁止 infinity --');

  let depthErr = '';
  try {
    await propfind({ baseUrl: base }, `${base}/电影`, 2 as 0 | 1);
  } catch (err) {
    depthErr = (err as Error).message;
  }
  truthy(/Depth 只允许/.test(depthErr), `★★ 运行时守卫：Depth=2 直接抛错（${depthErr}）`);

  // ★★ 调用方试图用 headers 覆盖 Depth —— 必须盖不住
  await propfind({ baseUrl: base }, `${base}/电影`, 1, { headers: { Depth: 'infinity' } });
  eq(mock.lastDepth(), '1', '★★★ opts.headers 无法覆盖 Depth（历史 bug：展开顺序写反）');

  truthy(
    !/['"]infinity['"]/.test(davSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')),
    '★ 协议层不会出现 infinity 字符串（类型守卫 + 运行时守卫双保险）',
  );

  // --------------------------------------------- 10. S6-5：Range 读取 + 远程探测
  console.log('\n-- S6-5：readRange / ≤8MB 上限 / 远程探测闭环 --');

  // ★★ 生命周期核对 ①：`list()` **绝不**触发 Range 探测
  const pNoProbe = new WebDavProvider({ sourceId: 20, libraryId: 20, baseUrl: base });
  await pNoProbe.list('');
  eq(
    pNoProbe.rangeCapability(), 'unknown',
    '★★ list() 跑完后仍是 unknown —— 枚举**绝不**顺手触发 Range 探测（用户核对项 2）',
  );

  const pRange = new WebDavProvider({ sourceId: 21, libraryId: 21, baseUrl: base });
  let beforeDetect = false;
  try {
    await pRange.readRange('', '电影/Dune.2021.mkv', 0, 99);
  } catch {
    beforeDetect = true;
  }
  truthy(
    beforeDetect,
    '★★ Range 未实测为 supported → readRange 被拒绝（★ 直接 GET 可能变成整文件下载）',
  );

  eq(
    await pRange.detectRange(''),
    'supported',
    '★ detectRange 不传样本时**自己挑一个真实文件**（拿目录去 GET 会被误判成 unsupported → 永久 0 字节探测）',
  );
  eq(pRange.rangeCapability(), 'supported', '实测后内存态 = supported');
  eq(effectiveProbeMode(pRange), 'header_only', '★ 支持 Range → 有效档位回到 header_only');

  const bytes = await pRange.readRange('', '电影/Dune.2021.mkv', 0, 99);
  eq(bytes.length, 100, '★ readRange 闭区间 [0,99] → 100 字节');
  truthy(
    mock.seenRanges().some((r) => r.endsWith('|0-99')),
    `★ 服务端收到的 Range 请求属实：${mock.seenRanges().slice(-1)[0] ?? ''}`,
  );

  // ★★ 8MB 硬上限
  let capBlocked = false;
  let capMsg = '';
  try {
    await pRange.readRange('', '电影/Dune.2021.mkv', 0, REMOTE_PROBE_BYTES); // 8MB + 1 字节
  } catch (err) {
    capBlocked = true;
    capMsg = (err as Error).message;
  }
  truthy(capBlocked, '★★ 请求超过 8MB → 抛错（REMOTE_PROBE_BYTES 是硬上限，绝不"再多读一点"）');
  truthy(capMsg.includes('超出探测上限'), `拒绝理由显式（${capMsg.slice(0, 48)}…）`);

  // ★★ 服务端忽略 Range → 206 闸门：不得把全量读回来
  const noRangeMock = await startMock({ range: false });
  try {
    const pNo = new WebDavProvider({
      sourceId: 22, libraryId: 22, baseUrl: `http://127.0.0.1:${noRangeMock.port}`,
    });
    eq(await pNo.detectRange(''), 'unsupported', 'mock 忽略 Range → unsupported');
    let rejected = false;
    try {
      await pNo.readRange('', '电影/Dune.2021.mkv', 0, 10);
    } catch {
      rejected = true;
    }
    truthy(rejected, '★★ 实测不支持 Range → readRange 一律拒绝（放行 = 整文件下载）');
    eq(
      noRangeMock.seenRanges().length, 0,
      '★★★ 拒绝发生在**发请求之前** —— 服务端一个 Range 请求都没收到',
    );
  } finally {
    await noRangeMock.close();
  }

  // ---- 远程探测闭环（Q-af：临时文件 + 单文件删除）
  let sawTmp = '';
  const rRemote = await probeRemoteHead(
    pRange,
    { rootPath: '', relPath: '电影/Dune.2021.mkv', sourceId: 21 },
    {
      mode: 'header_only',
      // ★ 注入假的 ffprobe（本环境没有 ffprobe；真实链路只差这一步）
      probeLocal: async (abs): Promise<Awaited<ReturnType<typeof probeRemoteHead>>> => {
        sawTmp = abs;
        return {
          status: 'ok', depth: 'full', audioTracks: [], subtitles: [],
          resolutionClass: '1080p', sourceTag: 'webdl', sourceTagConfidence: 0.8,
        };
      },
    },
  );
  eq(rRemote.status, 'ok', '★ 远程探测跑通：Range → 临时文件 → 本地探测');
  eq(rRemote.depth, 'header', '★★ 深度如实记为 header（只读了头 8MB，不是 full）');
  truthy(sawTmp.includes('probe') && sawTmp.endsWith('.part'), `临时文件命名自解释（…${sawTmp.slice(-24)}）`);
  eq(existsSync(sawTmp), false, '★★★ Q-af 规则 2：探测结束后临时文件**已删除**（单文件 unlink，非递归）');

  // ★ metadata_only → 0 字节（挂载盘 / 不支持 Range）
  let readCalls = 0;
  const stub: { readRange: () => Promise<Uint8Array>; probeMaxBytes: () => number | null } = {
    readRange: async (): Promise<Uint8Array> => { readCalls += 1; return new Uint8Array(1024); },
    probeMaxBytes: (): number => REMOTE_PROBE_BYTES,
  };
  const rSkip = await probeRemoteHead(
    stub, { rootPath: '', relPath: 'a.mkv', sourceId: 1 }, { mode: 'metadata_only' },
  );
  eq(rSkip.status, 'skipped', '★ metadata_only → skipped（挂载盘：0 字节）');
  eq(readCalls, 0, '★★ skipped 时 readRange **一次都没调用**（"0 字节"就是真的 0）');

  const emptyStub = {
    readRange: async (): Promise<Uint8Array> => new Uint8Array(0),
    probeMaxBytes: (): number => REMOTE_PROBE_BYTES,
  };
  const rEmpty = await probeRemoteHead(
    emptyStub, { rootPath: '', relPath: 'a.mkv', sourceId: 1 }, { mode: 'header_only' },
  );
  eq(rEmpty.status, 'failed', '★ 读到 0 字节 → failed（不静默当成功）');

  // ★ Q-af 规则 3：源码里没有递归删除
  const probeSrc = readFileSync(new URL('../scanner/probe.ts', import.meta.url), 'utf8');
  truthy(
    !/rm\s+-rf|rmSync\([^)]*recursive|rm\([^)]*recursive/.test(probeSrc),
    '★★ Q-af 规则 3 / D-020：probe.ts 里没有任何递归删除（只 unlink 自己创建的那个文件）',
  );

  // ------------------------------------------------- 11. S6-5：.strm 只识别
  console.log('\n-- S6-5：`.strm` 只识别（不解析 / 不探测）--');

  const strmEntry = entries.find((e) => e.ext === 'strm');
  truthy(strmEntry !== undefined, '★ .strm 产出与 mkv 同形状的 RawEntry');
  eq(
    strmEntry?.suspects.length ?? -1, 0,
    '★ .strm **不会**被"小于 100MB"误判成样片（它是几十字节的入口，不是样片）',
  );

  const dbS = openDb();
  const srcS = insertSource(dbS, { kind: 'webdav', name: 'strm 源' });
  const libS = insertLibrary(dbS, {
    source_id: srcS, name: '库S', root_path: '', content_kind: 'mixed',
  });
  const pS = new WebDavProvider({ sourceId: srcS, libraryId: libS, baseUrl: base });
  await pS.detectRange(''); // ★ 服务层职责：扫描前实测
  await runScan({
    db: dbS, provider: pS, library: { id: libS, sourceId: srcS, rootPath: '' },
  });
  const strmRow = listLibraryFiles(dbS, libS).find((r) => r.file_name.endsWith('.strm'));
  truthy(strmRow != null, '★★ .strm 正常入库（走同一条 Parser → Matcher → Importer 链路）');
  eq(strmRow?.probe_status ?? '', 'skipped', '★★ .strm → probe_status = skipped（0 字节，绝不读它的内容）');
  truthy(
    !mock.seenRanges().some((r) => r.includes('.strm')),
    '★★★ 服务端**没有**收到任何针对 `.strm` 的读取请求（不解析内部 URL = 不读文件）',
  );

  // --------------------------------------------------------------- 9. grep
  console.log('\n-- 契约：Scanner 不知道来源 --');

  const pipelineSrc = readFileSync(new URL('../scanner/pipeline.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  truthy(
    !/kind\s*===\s*['"](webdav|local)['"]/.test(pipelineSrc),
    '★ runScan() 里没有 kind === "webdav" / "local" 分支（ADR-0017 R2 / ADR-0006 §0.3）',
  );

  const wdSrc = readFileSync(new URL('../scanner/webdav.ts', import.meta.url), 'utf8');
  const noPrivateApi = !/openlist|cookie|扫码|验证码|转存|秒传/.test(
    wdSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''),
  );
  truthy(noPrivateApi, '★★ webdav.ts 里没有 115 / OpenList 私有 API 痕迹（ADR-0006 §0.2）');
  truthy(
    !/driver\s*===\s*['"]115['"]/.test(wdSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')),
    '★★ 协议层没有 `driver === "115"` 的分支（driver 不得改变协议行为）',
  );
} finally {
  await mock.close();
}

console.log(`\n=== ${pass} 项通过，${fails.length} 项失败 ===\n`);
if (fails.length > 0) {
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
