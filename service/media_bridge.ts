/**
 * Service · `media_bridge` converter（`S-4-A` · 媒体入口第一批）
 *
 * ★ 分层位置：
 *   UI → IPC Bridge → `service/ipc_host.ts`（命令入口）→ **本文件（converter 本体）**
 *     → `repository/bridge.ts`（SQL）→ `work` / `media_file`
 *
 * ★★ 一句话职责：**把扫描产生的 `media_file` 桥接成 UI 能消费的 `work`**。
 *   这是「扫得进 · 看不见」断点的唯一闭合点 —— 扫描只产 `media_file`
 *   （`scanner/pipeline.ts:248` `work_id: null`），而全站 UI 只消费 `work`
 *   （`service/adapter.ts:262`）；`insertWork()` 的非测试唯一调用点在
 *   `repository/match.ts:169`（`applyMatch`），而 `P-1` 关 matcher ⇒ `work` 恒 0。
 *
 * ★★★ `S-4-A` 硬边界（授权 §19 / §20，⛔ 越界即违规）：
 *   - ⛔ **不开 matcher**：不调用 `matchCandidate()` / `applyMatch()` / `buildWorkIndex()` / `indexAddWork()`
 *   - ⛔ **不进 metadata / artwork**：不写 `work_metadata` / `work_asset` / `asset`；`scrape_state` 恒 `'pending'`
 *   - ⛔ **不接入 TMDB / scraper / recommendation**（本轮新增禁令 `B-4`~`B-6`）：
 *         本文件**零外部 IO**（除 `db`），不发任何网络请求
 *   - ⛔ **不设 `work.featured`**（不编造 Hero 候选）⇒ Hero 仍空属**预期**（`Q-S4-1b`）
 *   - ⛔ **不改 `ScanResult`**、⛔ **不改已有 command**、⛔ **不改 UI**
 *
 * ★★ 命名纪律（用户补充要求 2）：本文件与 `repository/bridge.ts` 一律用
 *   `bridge*` / `group*` / `link*` / `nominate*` 命名，
 *   ⛔ **不得**让未来代码误读为 matcher 的一部分（本文件**不是** matcher 的简化版，
 *   它是「matcher 关闭时的最小桥接」，二者将来**并存**而非互相替代）。
 *
 * ★★ 补充要求 1：`groupKey` **仅是本次桥接的临时分组键**，
 *   ⛔ **不得**声明为「媒体唯一身份」—— 不写 schema、不加唯一约束、不进 DTO/契约、
 *   不在任何注释中称其为「身份键 / identity」。它是**归并启发式**，不是身份。
 */

import type { Db } from '../repository/db.ts';
import { tx } from '../repository/db.ts';
import { getLibrary } from '../repository/library.ts';
import { insertWork } from '../repository/work.ts';
import { matchKey, parseFileName } from '../repository/parser.ts';
import type { ContentKind, ParsedName } from '../repository/parser.ts';
import { nominatePrimary } from '../repository/scan.ts';
import type { PrimaryCandidate } from '../repository/scan.ts';
import {
  countLinkedFiles,
  linkFileToWork,
  listUnlinkedFiles,
  listWorksForBridge,
  nominatePrimaryForWork,
} from '../repository/bridge.ts';
import type { MediaFileRow, WorkRow } from '../repository/types.ts';

/* ------------------------------------------------------------------ DTO */

/**
 * `media_bridge` 的 Response 载荷 `{ result: BridgeResult }`。
 *
 * ★★ 键集 == **7 键，不多不少**（`S4A` 门禁做**严格相等**断言）。
 */
export interface BridgeResult {
  /** 本次作用范围（入参原样回显；`null` = 全库） */
  libraryId: number | null;
  /** 候选行数（`work_id IS NULL` 且未标缺失） */
  scanned: number;
  /** 新建 `work` 数 */
  created: number;
  /** 复用既有 `work` 的**组数** */
  reused: number;
  /** 回填 `media_file.work_id` 的行数 */
  linked: number;
  /** `parse_confidence < 0.5` 的**组数**（★ 仍建作品，⛔ 不丢弃、⛔ 不猜） */
  needsReview: number;
  /** 已绑定而跳过的行数（重跑时用它解释「为什么什么都不做」） */
  skipped: number;
}

/** ★ 契约键集（`S4A` 断言用）—— 与上面的 `interface` **必须逐字一致**。 */
export const BRIDGE_RESULT_KEYS: readonly (keyof BridgeResult)[] = [
  'libraryId',
  'scanned',
  'created',
  'reused',
  'linked',
  'needsReview',
  'skipped',
];

/** 内部计数（比 `BridgeResult` 多不了什么，但投影层保持与 `scan_result.ts` 同构） */
export interface BridgeCounts {
  libraryId: number | null;
  scanned: number;
  created: number;
  reused: number;
  linked: number;
  needsReview: number;
  skipped: number;
}

/** 纯投影：计数 → 契约形状（键集 == `BRIDGE_RESULT_KEYS`） */
export function toBridgeResult(c: BridgeCounts): BridgeResult {
  return {
    libraryId: c.libraryId,
    scanned: c.scanned,
    created: c.created,
    reused: c.reused,
    linked: c.linked,
    needsReview: c.needsReview,
    skipped: c.skipped,
  };
}

/* ------------------------------------------------------------------ 入参 / 出参 */

export interface BridgeOptions {
  /** 限定媒体库；`null` / 不传 = 全库。必须为正整数 */
  libraryId?: number | null;
  /** 处理条数上限；必须为正整数 */
  limit?: number;
  /** 只统计不落库（预演 / 验收用） */
  dryRun?: boolean;
}

export type BridgeFailureCode = 'validation_failed' | 'not_found';

export type BridgeOutcome =
  | { ok: true; result: BridgeResult }
  | { ok: false; code: BridgeFailureCode; message: string };

/* ------------------------------------------------------------------ 主流程 */

/**
 * `media_file → work` 基础桥接。
 *
 * ★★ **同步**、**一次性**、**可重入**（`C2-A` 同律）：一次调用出**终态**；
 *    ⛔ 无 jobId、⛔ 无中间态、⛔ 无 timeout / cancel、⛔ 不发事件。
 *
 * ★ **幂等**：再跑 ⇒ `scanned = 0`、`created = 0`、`linked = 0`，
 *   `skipped = N`（全部已绑定）⇒ `work` / `media_file` 行数**不增**。
 *
 * ★ **事务**：写路径整体包一个 `tx()`；⛔ 单条失败不继续（桥接低频且可重入，
 *   整体回滚优于「半桥接」状态 —— 与 `importBatch()` 的取向不同，⛔ 勿照抄）。
 *
 * @param db 已打开的数据库（调用方负责生命周期）
 * @returns `BridgeOutcome`；`ok:false` 时 `code` ∈ { `validation_failed`, `not_found` }（⛔ 零新增错误码）
 */
export function bridgeMediaFiles(db: Db, opts: BridgeOptions = {}): BridgeOutcome {
  /* ---- 1. 校验（⛔ 不静默兜底、不猜语义） ---- */
  let libraryId: number | null = null;
  if (opts.libraryId !== undefined && opts.libraryId !== null) {
    if (
      typeof opts.libraryId !== 'number' ||
      !Number.isInteger(opts.libraryId) ||
      opts.libraryId <= 0
    ) {
      return {
        ok: false,
        code: 'validation_failed',
        message: 'libraryId must be a positive integer',
      };
    }
    libraryId = opts.libraryId;
  }

  let limit: number | null = null;
  if (opts.limit !== undefined && opts.limit !== null) {
    if (typeof opts.limit !== 'number' || !Number.isInteger(opts.limit) || opts.limit <= 0) {
      return { ok: false, code: 'validation_failed', message: 'limit must be a positive integer' };
    }
    limit = opts.limit;
  }

  const dryRun = opts.dryRun === true;
  const scope = {
    ...(libraryId !== null ? { libraryId } : {}),
    ...(limit !== null ? { limit } : {}),
  };

  /* ---- 2. 库存在性 + 解析先验 ---- */
  let contentKind: ContentKind | null = null;
  if (libraryId !== null) {
    const lib = getLibrary(db, libraryId);
    if (!lib) {
      return { ok: false, code: 'not_found', message: `library ${libraryId} not found` };
    }
    contentKind = lib.content_kind ?? null;
  }

  /* ---- 3. 候选 + 已绑定计数 ---- */
  const files = listUnlinkedFiles(db, scope);
  const counts: BridgeCounts = {
    libraryId,
    scanned: files.length,
    created: 0,
    reused: 0,
    linked: 0,
    needsReview: 0,
    skipped: countLinkedFiles(db, scope),
  };

  /* ---- 4. 解析 + 临时分组（★ groupKey 仅本次桥接用，⛔ 非媒体身份） ---- */
  const parsedByFile = new Map<number, ParsedName>();
  const groups = new Map<string, MediaFileRow[]>();
  for (const f of files) {
    const parsed = parseFileName(f.file_name, {
      contentKind,
      dirTitle: dirTitleOf(f.rel_path),
    });
    parsedByFile.set(f.id, parsed);
    const groupKey = groupKeyOf(parsed.cleanTitle, parsed.year);
    const bucket = groups.get(groupKey);
    if (bucket) bucket.push(f);
    else groups.set(groupKey, [f]);
  }

  /* ---- 5. 既有作品索引（同样以 groupKey 为键；⛔ 不落库、不建唯一约束） ---- */
  const workIdByGroup = new Map<string, number>();
  for (const ref of listWorksForBridge(db)) {
    const key = groupKeyOf(ref.title, ref.year);
    if (!workIdByGroup.has(key)) workIdByGroup.set(key, ref.id); // 同键取 id 最小（ORDER BY id）
  }

  /* ---- 6. 逐组：复用 / 新建 → 回填 → 提名主版本 ---- */
  const run = (): void => {
    for (const [groupKey, rows] of groups) {
      const head = rows[0]!;
      const parsed = parsedByFile.get(head.id)!;
      if (parsed.confidence < 0.5) counts.needsReview += 1;

      let workId: number | null = workIdByGroup.get(groupKey) ?? null;
      if (workId !== null) {
        counts.reused += 1;
      } else {
        counts.created += 1;
        if (!dryRun) {
          workId = insertWork(db, {
            kind: kindOf(parsed.kindHint),
            title: parsed.title,
            year: parsed.year,
            /* ★ 与 `repository/match.ts:169` 完全同形（不传 `sort_title`，最小差异） */
            scrape_state: 'pending',
          });
          workIdByGroup.set(groupKey, workId);
        }
      }

      for (const f of rows) {
        counts.linked += 1;
        if (!dryRun && workId !== null) linkFileToWork(db, f.id, workId);
      }

      if (!dryRun && workId !== null) {
        const primaryId = pickPrimaryId(rows);
        if (primaryId !== null) nominatePrimaryForWork(db, workId, primaryId);
      }
    }
  };

  if (dryRun) run();
  else tx(db, run);

  return { ok: true, result: toBridgeResult(counts) };
}

/* ------------------------------------------------------------------ 纯函数 */

/**
 * ★★ **临时分组键**（`D-S4A-2`）。
 *
 * ⛔⛔ **这不是媒体唯一身份** ——
 *   ⛔ 不写 schema、⛔ 不加唯一约束/索引、⛔ 不进 DTO / 契约、
 *   ⛔ 不在任何地方称其为「媒体 ID / 身份键 / identity」。
 *   它只是本次桥接用来把「同一部片子的多个版本」聚成一组的**启发式键**。
 *   （真正的身份归属留待 matcher 阶段裁决；本批 `P-1` 不开 matcher。）
 *
 * ★ 与未来 matcher 同源：复用 `repository/parser.ts:127` 的 `matchKey()`
 *   （该函数是既有**纯函数**，调用它 ⛔ 不等于开 matcher）。
 */
function groupKeyOf(title: string, year: number | null): string {
  return `${matchKey(title)}|${year ?? ''}`;
}

/**
 * `ParsedName.kindHint` → `WorkRow['kind']`（`D-S4A-3`）。
 *
 * ★ `unknown → other`；⛔ 不猜 `documentary` / `variety` / `homevideo`。
 */
function kindOf(hint: ParsedName['kindHint']): WorkRow['kind'] {
  switch (hint) {
    case 'movie':
      return 'movie';
    case 'series':
      return 'series';
    case 'anime':
      return 'anime';
    default:
      return 'other';
  }
}

/**
 * 父目录名，作为文件名解析不出标题时的兜底。
 *
 * ★ 取法与 `scanner/pipeline.ts:219-221` 完全一致（保证扫描与桥接解析结果可对齐）。
 */
function dirTitleOf(relPath: string): string | null {
  const i = relPath.lastIndexOf('/');
  if (i <= 0) return null;
  const parts = relPath.slice(0, i).split('/');
  return parts[parts.length - 1] || null;
}

/**
 * 组内提名默认播放版本（**只算不写**）。
 *
 * ★ 复用既有纯函数 `nominatePrimary()`（`repository/scan.ts:295`）：
 *   分辨率 → HDR → 码率 → 本地优先 → id 最小（稳定，不抖动）。
 * ★ `size_untrusted = 1` 的行**排除**（size 不可信 ⇒ 不得据此提名）；
 *   若全部不可信 ⇒ 返回 `null`（该组本次不提名，`is_primary` 保持原值）。
 */
function pickPrimaryId(rows: readonly MediaFileRow[]): number | null {
  const candidates: PrimaryCandidate[] = rows
    .filter((f) => f.size_untrusted !== 1)
    .map((f) => ({
      id: f.id,
      width: f.width,
      height: f.height,
      hdrType: f.hdr_type,
      bitrateKbps: f.bitrate_kbps,
    }));
  if (candidates.length === 0) return null;
  return nominatePrimary(candidates);
}
