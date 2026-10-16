#!/usr/bin/env node
/**
 * MyCinema · **UI 桥接器**（P9 Step 4 · UI Integration · **S0**）
 *
 * ★ 裁决 **Q1 方案①**：构建期快照桥。
 *
 *   service/adapter.ts（L5）
 *         ↓  本脚本（Node 侧执行）
 *   prototype/data/ui.js   ← ★ **必须是 `.js`，不是 `.json`**
 *         ↓  <script src="data/ui.js">
 *   window.UI_DATA
 *         ↓
 *   prototype/app.js（经 mock.js 的出口读取）
 *
 * ★★ 为什么是 `.js`：`prototype/` 是 **`file://`** 环境，origin 为 `null`，
 *   `fetch('data.json')` 会被拦掉；`<script src>` 不受此限。
 *   这样 `visual-check.mjs` / `section_manage_verify.mjs` 的启动方式**一行都不用改**。
 *
 * ★★ 种子来源 = `prototype/mock.js`（**只读解析，不改它一个字**）。
 *   理由：mock.js 是"UI 行为规格说明书"（频道结构 / 专辑 / artwork fallback / UI 边界），
 *   拿它当种子，既让视觉环境有内容，又能真跑通 DB → L3 → L4 → L5 全链路。
 *   ⚠️ 本脚本**不删除、不重构 mock.js**。
 *
 * 运行：
 *   node --experimental-strip-types --experimental-sqlite tools/ui_bridge.mjs
 *
 * 产物：`prototype/data/ui.js`（`window.UI_DATA = {...}`）
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { openDb, now } from '../repository/db.ts';
import { seedSystemChannels, updateChannel } from '../repository/channel.ts';
import { insertWork, updateWork } from '../repository/work.ts';
import { insertSection } from '../repository/section.ts';
import {
  insertCollection, addCollectionItem,
} from '../repository/collection.ts';
import { insertMediaFile } from '../repository/media_file.ts';
import { upsertState } from '../repository/playback.ts';
import { insertAsset } from '../repository/asset.ts';
import { upsertArtwork } from '../repository/artwork.ts';
import { legacyToCanonical } from '../service/rule_resolver.ts';
import * as A from '../service/adapter.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const MOCK_PATH = resolve(ROOT, 'prototype/mock.js');
const OUT_PATH = resolve(ROOT, 'prototype/data/ui.js');

// ------------------------------------------------------------------ 1. 读 mock（只读）

/**
 * ★ 在 Node 里跑 `mock.js` —— 只为了取它的数据常量。
 *   mock.js 是浏览器脚本，顶层只有 const / function / `window.MOCK = {...}`，
 *   补三个不会被执行到的 shim 即可（`generateArtwork` 里的 `document` 不会被调用）。
 */
function loadMock() {
  const src = readFileSync(MOCK_PATH, 'utf8');
  const sandbox = {
    window: {},
    console,
    document: { createElement: () => ({ getContext: () => ({}), style: {} }) },
    Image: class {},
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const M = sandbox.window.MOCK;
  if (!M || !Array.isArray(M.WORKS)) throw new Error('mock.js 解析失败：拿不到 window.MOCK');
  return M;
}

const MOCK = loadMock();

// ------------------------------------------------------------------ 2. 建库 + 播种

/** mock 的字符串 id → DB 的 INTEGER 主键 */
const workId = new Map();      // 'w01' -> 1
const sectionId = new Map();   // 's_m_watch' -> 1
const collectionId = new Map(); // 'c_m_top' -> 3

/** quality 展示串 → `{resolution_class, hdr_type}`（与 L4 `qualityOf()` 严格互逆） */
function parseQuality(q) {
  if (typeof q !== 'string' || q.length === 0) return { res: null, hdr: null };
  const hdr = q.endsWith(' HDR');
  const base = (hdr ? q.slice(0, -4) : q).trim().toLowerCase();
  const res = { '4k': '4k', '1080p': '1080p', '720p': '720p', 'sd': 'sd' }[base] ?? null;
  // ★ 反向时无法区分 dv / hdr10 —— 用 hdr10（UI 只显示"HDR"，不显示具体格式）
  return { res, hdr: hdr ? 'hdr10' : null };
}

/** ★ A1：评分阈值统一 8.5（mock 里写的是 8.4） */
function canonicalizeFilter(raw) {
  if (!raw) return null;
  const legacy = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (typeof legacy.ratingMin === 'number' && legacy.ratingMin < 8.5) legacy.ratingMin = 8.5;
  return JSON.stringify(legacyToCanonical(legacy));
}

function ensureMetadata(db, kind, slug, label) {
  const hit = db
    .prepare('SELECT id FROM metadata WHERE kind = ? AND slug = ?')
    .get(kind, slug);
  if (hit) return hit.id;
  const r = db
    .prepare('INSERT INTO metadata (kind, slug, label, created_at) VALUES (?,?,?,?)')
    .run(kind, slug, label, now());
  return Number(r.lastInsertRowid);
}

function slugify(label, i) {
  return `g${String(i).padStart(2, '0')}`;
}

function seed(db) {
  // ---- 频道 ----
  seedSystemChannels(db);
  for (const ch of MOCK.CHANNELS) {
    updateChannel(db, ch.id, {
      name: ch.name,
      theme: ch.theme || 'neutral',
      all_label: ch.allLabel ?? null,
      more_label: ch.moreLabel ?? null,
      scope: JSON.stringify(ch.scope ?? { kind: ch.id }),
    });
  }

  // ---- 作品 ----
  const genreIds = new Map();
  let favListId = 0;
  MOCK.WORKS.forEach((w, i) => {
    const id = insertWork(db, {
      kind: w.kind,
      title: w.title,
      original_title: w.original ?? null,
      year: w.year ?? null,
      rating: w.rating ?? null,
      runtime_min: w.runtime ?? null,
      overview: w.overview ?? null,
      tagline: w.tagline ?? null,
      featured: w.hero === true,
      featured_order: w.hero === true ? i + 1 : null,
    });
    workId.set(w.id, id);

    // genres（中文标签 → metadata(kind='genre')）
    (w.genres ?? []).forEach((label) => {
      if (!genreIds.has(label)) genreIds.set(label, ensureMetadata(db, 'genre', slugify(label, genreIds.size + 1), label));
      db.prepare('INSERT INTO work_metadata (work_id, metadata_id) VALUES (?,?)')
        .run(id, genreIds.get(label));
    });

    // favorite（user_list）
    if (w.favorite === true) {
      if (favListId === 0) {
        const r = db
          .prepare('INSERT INTO user_list (kind, name, sort_order, created_at, updated_at) VALUES (?,?,?,?,?)')
          .run('favorite', '收藏', 0, now(), now());
        favListId = Number(r.lastInsertRowid);
      }
      db.prepare('INSERT INTO user_list_item (user_list_id, work_id, added_at) VALUES (?,?,?)')
        .run(favListId, id, now());
    }

    // media_file（quality 反解，供 L4 quality resolver）
    const { res, hdr } = parseQuality(w.quality);
    const f = insertMediaFile(db, {
      rel_path: `m/${w.id}.mkv`,
      file_name: `${w.id}.mkv`,
      work_id: id,
      is_primary: true,
    });
    db.prepare('UPDATE media_file SET resolution_class = ?, hdr_type = ?, size_bytes = ?, audio_channels = ? WHERE id = ?')
      .run(res, hdr, 8_000_000_000 + (i * 137_000_000), 6, f);

    // playback_state（进度）
    if (w.progress) {
      upsertState(db, {
        media_file_id: f,
        work_id: id,
        position_sec: w.progress.pos,
        duration_sec: w.progress.dur,
        completed: false,
        last_played_at: 10_000 - i,
      });
    }
  });

  // ---- 频道 hero（DB 作品 id 数组） ----
  for (const ch of MOCK.CHANNELS) {
    const ids = (ch.hero ?? []).map((k) => workId.get(k)).filter((v) => typeof v === 'number');
    updateChannel(db, ch.id, { hero: JSON.stringify(ids) });
  }

  // ---- 栏目 ----
  for (const s of MOCK.SECTIONS) {
    const id = insertSection(db, {
      channel_id: s.channel,
      name: s.name,
      kind: s.kind,
      sort_order: s.order ?? 0,
      visible: s.visible !== false,
    });
    sectionId.set(s.id, id);
  }

  // ---- 合集 ----
  // ★ mock 的合集**不自带 `channel`** —— 归属来自 `CHANNELS[].collections[]`（单向持有，避免双份真相）。
  //   `c.section` 则由 mock 在加载时按 `COLLECTION_SECTION` 表补上（mock.js:500）。
  const colChannel = new Map();
  for (const ch of MOCK.CHANNELS) {
    for (const cid of (ch.collections ?? [])) colChannel.set(cid, ch.id);
  }

  MOCK.COLLECTIONS.forEach((c, i) => {
    const id = insertCollection(db, {
      name: c.name,
      subtitle: c.subtitle ?? null,
      type: c.type ?? 'list',
      source: c.source ?? 'manual',
      filter: canonicalizeFilter(c.filter),
      sort: c.sort ?? null,
      layout: c.layout ?? 'rail',
      channel_id: colChannel.get(c.id) ?? null,
      section_id: c.section ? (sectionId.get(c.section) ?? null) : null,
      sort_order: i + 1,
      visible: c.visible !== false,
      owner: 'system',
    });
    collectionId.set(c.id, id);

    // manual 合集的条目
    (c.items ?? []).forEach((wk, k) => {
      const wid = workId.get(wk);
      if (typeof wid === 'number') addCollectionItem(db, id, wid, k);
    });
  });

  // ---- 专辑（ADR-0002：album 已退役，合并于 collection） ----
  MOCK.ALBUMS.forEach((a, i) => {
    const id = insertCollection(db, {
      name: a.title,
      subtitle: a.desc ?? null,
      type: 'theme',
      source: 'manual',
      layout: 'shelf',
      channel_id: null,
      section_id: null,
      sort_order: 100 + i,
      visible: true,
      owner: 'user',
      pinned: a.pinned === true,
    });
    collectionId.set(a.id, id);
    (a.works ?? []).forEach((wk, k) => {
      const wid = workId.get(wk);
      if (typeof wid === 'number') addCollectionItem(db, id, wid, k);
    });
  });

  // ★ 一部作品挂上 poster_asset_id —— 否则 L3 的 poster 批量查询整批跳过（计数会少 1）
  const assetId = insertAsset(db, { kind: 'poster', origin: 'generated', width: 400, height: 600 });
  upsertArtwork(db, {
    asset_id: assetId, tier: 'poster', width: 400, height: 600, status: 'ready',
  });
  const anyWork = workId.get(MOCK.WORKS[0].id);
  if (typeof anyWork === 'number') updateWork(db, anyWork, { poster_asset_id: assetId });
}

// ------------------------------------------------------------------ 3. palette provider（仅桥接期）

/**
 * ★ 桥接期的 palette provider —— **不是生产路径**。
 *
 * 真实架构里 palette 来自 visual service（尚未实现）。这里直接拿 mock 里
 * **作品声明的调色板** 顶上，让视觉环境与改造前尽量接近：
 *   · `base/mid/accent/alt` ← mock 的 `work.palette`（3 个 hex）
 *   · `lum` ← mock 的 `SUBJECT_HINT`（right→0.9 / left→0.1 / center→0.5），
 *     这样 `subjectOf()` 能还原 Hero 的"主体在左/右/居中"判定
 *
 * ⚠️ 生产接入时换成 visual service 的 provider 即可，**adapter 一行不改**。
 */
function buildPaletteProvider() {
  const byDbId = new Map();
  for (const w of MOCK.WORKS) {
    const dbId = workId.get(w.id);
    if (typeof dbId !== 'number') continue;
    const p = w.palette ?? ['#111111', '#444444', '#888888'];
    const lum = { right: 0.9, left: 0.1, center: 0.5 }[MOCK.subjectOf({ id: w.id })] ?? 0.5;
    byDbId.set(dbId, {
      base: p[0],
      mid: p[1] ?? p[0],
      accent: p[2] ?? p[1] ?? p[0],
      alt: p[2] ?? p[0],
      lum,
    });
  }
  return (dbId) => byDbId.get(dbId) ?? null;
}

// ------------------------------------------------------------------ 4. 导出 UI_DATA

function buildUiData(db, provider) {
  const channels = A.visibleChannels(db);
  const data = {
    /* ---- 元信息（便于排查 / 校验） ---- */
    meta: {
      generatedAt: new Date().toISOString(),
      source: 'tools/ui_bridge.mjs · prototype/mock.js → in-memory DB → service/adapter.ts',
      contract: 'P9 Step 4 · L5 UI Contract',
      note: '构建期快照。改了 mock.js 或 DB 后需重跑本脚本。',
    },

    /* ---- 常量 ---- */
    KIND_LABEL: A.KIND_LABEL,
    SYSTEM_STATUS: A.SYSTEM_STATUS,

    /* ---- 导航 / 频道 ---- */
    navItems: A.navItems(db),
    channels,
    managementChannels: A.managementChannels(db),
    channelById: Object.fromEntries(channels.map((c) => [c.id, c])),

    /* ---- 首页 ---- */
    heroWorks: A.heroWorks(db, 20, provider),
    continueWorks: A.continueWorks(db, 20, provider),
    albums: A.albums(db, provider),
    allWorks: A.allWorks(db, 500, provider),
    firstWork: A.firstWork(db, provider),

    /* ---- 频道大厅（按可见频道逐个预生成 → 运行时 0 次查询） ---- */
    channelData: Object.fromEntries(
      channels.map((c) => [c.id, A.channelData(db, c.id, provider)]),
    ),

    /* ---- 档案室 ---- */
    scopeWorks: Object.fromEntries(channels.map((c) => [c.id, A.scopeWorks(db, c.id, provider)])),

    /* ---- 统计 ---- */
    libraryStats: A.libraryStats(db),
  };

  // ---- ★ S1 前置补产（用户 2026-09-27 确认） ----
  // ⚠️ 三者都是**构建产物**，不是新的长期数据层接口：
  //    构建期生成、运行时零查询、不进 adapter 契约（UiWork 仍是 14 键）。
  data.workById = Object.fromEntries(data.allWorks.map((w) => [w.id, w]));

  const collIds = [
    ...new Set(
      Object.values(data.channelData).flatMap((cd) => [
        ...cd.collections.map((c) => c.id),
        ...cd.sections.flatMap((g) => g.collections.map((c) => c.id)),
      ]),
    ),
  ];
  data.collectionItemsById = Object.fromEntries(
    collIds
      .map((cid) => [cid, A.collection(db, cid, provider)])
      .filter(([, v]) => v !== null),
  );

  const ctx = A.withFiles(db, data.allWorks.map((w) => A.parseWorkId(w.id).id), provider);
  data.mediaInfoById = Object.fromEntries(
    data.allWorks.map((w) => [w.id, A.mediaInfoOf(w, ctx)]),
  );

  return data;
}

// ------------------------------------------------------------------ 5. 写盘

/**
 * ★ 产出 UI 快照（可重复调用；不写盘）。
 * 单独导出是为了让 `tools/ui_bridge_check.mjs` **在进程内**复用它
 * （Windows 沙箱下 `spawnSync(node)` 会 EBUSY，验收脚本不能靠起子进程）。
 */
export function buildSnapshot() {
  const db = openDb();                 // ★ 内存库：每次重建，不落盘、不污染任何文件
  seed(db);
  const provider = buildPaletteProvider();
  return { db, data: buildUiData(db, provider) };
}

/** 把快照写成 `prototype/data/ui.js` */
export function writeUiJs(data) {
  mkdirSync(dirname(OUT_PATH), { recursive: true });

  // ★ 输出 `.js`（不是 `.json`）—— file:// 下 <script> 能加载、fetch 不能
  const body = JSON.stringify(data, null, 2);
  writeFileSync(
    OUT_PATH,
    `/* ★ 自动生成，请勿手改 —— 由 \`tools/ui_bridge.mjs\` 产出。
 * 改数据请改 \`prototype/mock.js\` 或 DB，然后重跑：
 *   node --experimental-strip-types --experimental-sqlite tools/ui_bridge.mjs
 *
 * ★ 为什么是 .js 不是 .json：prototype 是 file:// 环境，fetch('x.json') 会被 origin null 拦掉。
 */
window.UI_DATA = ${body};
`,
    'utf8',
  );

  const chCount = Object.keys(data.channelData).length;
  console.log(`✅ ${OUT_PATH}`);
  console.log(`   作品 ${data.allWorks.length} ｜ 频道 ${data.channels.length} ｜ `
    + `大厅预生成 ${chCount} ｜ 专辑 ${data.albums.length} ｜ 继续观看 ${data.continueWorks.length} ｜ `
    + `Hero ${data.heroWorks.length}`);
  console.log(`   统计：${JSON.stringify(data.libraryStats)}`);
}

/**
 * ★ 只有**直接运行**本文件时才写盘（`tools/ui_bridge_check.mjs` 会 import 它，不能顺带写盘）。
 *   Windows 沙箱下 `spawnSync(node)` 会 EBUSY，所以验收脚本走 import，不跑子进程。
 */
const isEntry = process.argv[1]
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) writeUiJs(buildSnapshot().data);
