/**
 * Repository · match（Importer 的归并部分 = 五层里的 Importer，Matcher 的下游）
 *
 * 见 docs/SCAN_SYSTEM_DESIGN.md §5（S5 定稿 2026-09-26）。
 *
 * ★★ 分工（改代码前必读）
 *   `scanner/matcher.ts`  = **Matcher**：纯函数，只做"属于哪部作品"的判断，零写库
 *   本文件               = **Importer**：把 MatchDecision 落到库里 + 人工修正入口
 *
 *   两者**不能合并** —— 合并之后决策就没法脱离数据库单测了。
 *
 * ★ 本文件不做：网络搜索 / TMDB 匹配 / AI 识别 / 海报获取（设计 §11，Step 5 才碰）。
 *
 * ★ media_file = 视频文件。图片资源在 asset.ts，禁止混用。
 */

import type { Db } from './db.ts';
import { now, updateRow } from './db.ts';
import { matchKey } from './parser.ts';
import { insertWork } from './work.ts';
import { upsertSeason, upsertEpisode } from './episode.ts';
import { getMediaFile } from './media_file.ts';
import type { MediaFileRow, WorkRow } from './types.ts';

// ------------------------------------------------------------------ 类型

/** ★ 四种结果（设计 §5.0）。'manual' 是第五种状态，表示"人处理过" */
export type MatchOutcome = 'exact' | 'fuzzy' | 'conflict' | 'unknown';
export type MatchState = MatchOutcome | 'manual';

/** 命中策略（审计与调试用，会随 match_note 一起留痕） */
export type MatchStrategy =
  | 'manual'      // 用户手工绑定 / 锁定 → 原样沿用
  | 'directory'   // 同目录已有文件绑定到同一作品
  | 'title_year'  // 归并键 + 年份全等
  | 'title_only'  // 归并键等、库内唯一（无年份也可）
  | 'year_near'   // 归并键等、年份差 1（fuzzy）
  | 'create_new'  // 无命中 / 年份差 ≥2 → 新建作品
  | 'ambiguous'   // 多个候选且无法消歧（conflict）
  | 'unparsed'    // 文件名解析失败（unknown）
  | 'no_episode'; // 已归入作品，但集号解析不出来

/** Work 索引条目（内存结构，不落库 —— 见 0003_match.sql 文件头） */
export interface WorkRef {
  id: number;
  title: string;
  /** = matchKey(title) */
  key: string;
  year: number | null;
  kind: WorkRow['kind'];
}

export interface WorkIndex {
  byKey: Map<string, WorkRef[]>;
  byId: Map<number, WorkRef>;
}

/** Matcher 的输出（**纯数据**，不含任何写库动作） */
export interface MatchDecision {
  outcome: MatchOutcome;
  strategy: MatchStrategy;
  /** 0–1 */
  confidence: number;
  /** 复用已有作品；为 null 时看 createWork */
  workId: number | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  /** 动漫绝对集数（写入 episode.absolute_number） */
  absoluteNumber: number | null;
  /** 需要新建的作品（Importer 负责 insert） */
  createWork: { title: string; year: number | null; kind: WorkRow['kind'] } | null;
  needsReview: boolean;
  reviewReason: string | null;
  /** conflict 时的候选 work id —— UI 要能二选一直接确认 */
  candidates: number[];
}

// ------------------------------------------------------------------ Work 索引

export function buildWorkIndex(works: readonly WorkRef[]): WorkIndex {
  const byKey = new Map<string, WorkRef[]>();
  const byId = new Map<number, WorkRef>();
  for (const w of works) {
    const arr = byKey.get(w.key);
    if (arr) arr.push(w);
    else byKey.set(w.key, [w]);
    byId.set(w.id, w);
  }
  return { byKey, byId };
}

/** 从库里载入全部未删除作品，建归并索引。一次扫描调一次。 */
export function loadWorkIndex(db: Db): WorkIndex {
  const rows = db
    .prepare(
      `SELECT id, title, year, kind FROM work
        WHERE deleted_at IS NULL
        ORDER BY id`,
    )
    .all() as unknown as { id: number; title: string; year: number | null; kind: WorkRow['kind'] }[];

  return buildWorkIndex(
    rows.map((r) => ({
      id: r.id,
      title: r.title,
      key: matchKey(r.title),
      year: r.year,
      kind: r.kind,
    })),
  );
}

/**
 * ★ 扫描过程中新建的作品**必须即时回写索引**。
 *
 * 否则同一目录下的第二个版本（`Interstellar.2014.mkv` 之后的 `...REMUX.mkv`）
 * 会再建一部重复的片子 —— S5 的头号验收点就是这个。
 */
export function indexAddWork(index: WorkIndex, ref: WorkRef): void {
  const arr = index.byKey.get(ref.key);
  if (arr) arr.push(ref);
  else index.byKey.set(ref.key, [ref]);
  index.byId.set(ref.id, ref);
}

// ------------------------------------------------------------------ 落库

export interface ApplyMatchResult {
  workId: number | null;
  seasonId: number | null;
  episodeId: number | null;
  /** 本次新建的作品（供调用方回写索引）；未新建则 null */
  createdWork: WorkRef | null;
}

/**
 * 把 MatchDecision 写进 media_file（+ 必要时建 work / season / episode）。
 *
 * ★★ 两条铁律
 *   1. `match_locked = 1` 的行 → **一个字段都不写**，直接返回现有值。
 *      "用户认可过的归属被重新扫描覆盖"是明确禁止的（设计 §5.4）。
 *   2. `conflict` / `unknown` → **不清空**已有的 work_id / episode_id。
 *      "不自动猜"不等于"把上一轮的正确结果抹掉"。
 */
export function applyMatch(
  db: Db,
  fileId: number,
  decision: MatchDecision,
): ApplyMatchResult {
  const row = getMediaFile(db, fileId);
  if (!row) throw new Error(`applyMatch: media_file#${fileId} 不存在`);

  /* ---- 1. 用户锁 → 直接沿用 ---- */
  if (row.match_locked === 1) {
    return {
      workId: row.work_id,
      seasonId: null,
      episodeId: row.episode_id,
      createdWork: null,
    };
  }

  /* ---- 2. 作品：复用 / 新建 / 保留原值 ---- */
  let workId = decision.workId;
  let createdWork: WorkRef | null = null;

  if (workId === null && decision.createWork) {
    const spec = decision.createWork;
    workId = insertWork(db, {
      kind: spec.kind,
      title: spec.title,
      year: spec.year,
      scrape_state: 'pending',
    });
    createdWork = {
      id: workId,
      title: spec.title,
      key: matchKey(spec.title),
      year: spec.year,
      kind: spec.kind,
    };
  }

  // conflict / unknown 且没让新建 → 保留上一轮的结果（可能是 null，也可能是旧绑定）
  const finalWorkId = workId ?? row.work_id;

  /* ---- 3. 季 / 集 ---- */
  let seasonId: number | null = null;
  let episodeId: number | null = row.episode_id;

  if (finalWorkId !== null && decision.seasonNumber !== null) {
    seasonId = upsertSeason(db, {
      work_id: finalWorkId,
      season_number: decision.seasonNumber,
    });
    if (decision.episodeNumber !== null) {
      episodeId = upsertEpisode(db, {
        season_id: seasonId,
        work_id: finalWorkId,
        episode_number: decision.episodeNumber,
        absolute_number: decision.absoluteNumber,
      });
    }
  }

  /* ---- 4. 写回本行 ---- */
  updateRow(
    db,
    'media_file',
    fileId,
    {
      work_id: finalWorkId,
      episode_id: episodeId,
      match_state: decision.outcome,
      match_confidence: decision.confidence,
      match_note: buildNote(decision),
      updated_at: now(),
    },
    MATCH_COLUMNS,
  );

  return { workId: finalWorkId, seasonId, episodeId, createdWork };
}

function buildNote(decision: MatchDecision): string | null {
  if (!decision.reviewReason && decision.candidates.length === 0) return null;
  return JSON.stringify({
    strategy: decision.strategy,
    reason: decision.reviewReason,
    ...(decision.candidates.length > 0 ? { candidates: decision.candidates } : {}),
  });
}

/** applyMatch / 人工修正 允许写的列（白名单） */
const MATCH_COLUMNS = [
  'work_id', 'episode_id', 'match_state', 'match_confidence',
  'match_locked', 'match_note', 'updated_at',
] as const;

// ------------------------------------------------------------------ 人工修正入口

export interface ManualBindTarget {
  workId: number;
  /** 剧集必填；电影省略 */
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  note?: string | null;
}

/**
 * ★ 用户确认绑定 → 写归属 + 打锁（`match_locked = 1`）。
 *
 * 之后任何一次扫描都**不会**改写这一行，直到 `unlockMatch()`。
 */
export function bindManual(
  db: Db,
  fileId: number,
  target: ManualBindTarget,
): void {
  let episodeId: number | null = null;
  if (target.seasonNumber != null) {
    const seasonId = upsertSeason(db, {
      work_id: target.workId,
      season_number: target.seasonNumber,
    });
    if (target.episodeNumber != null) {
      episodeId = upsertEpisode(db, {
        season_id: seasonId,
        work_id: target.workId,
        episode_number: target.episodeNumber,
      });
    }
  }

  updateRow(
    db,
    'media_file',
    fileId,
    {
      work_id: target.workId,
      episode_id: episodeId,
      match_state: 'manual',
      match_confidence: 1,
      match_locked: 1,
      match_note: target.note ?? '用户确认绑定',
      updated_at: now(),
    },
    MATCH_COLUMNS,
  );
}

/**
 * ★ 用户解除绑定 → 清空归属 + 打锁。
 *
 * ★★ `match_locked = 1` 且 `work_id IS NULL` 是**合法状态**，
 *    含义是"用户明确说过：这个不要归"。重新扫描必须原样保留，不许偷偷再归一次。
 */
export function unbindManual(db: Db, fileId: number, note?: string): void {
  updateRow(
    db,
    'media_file',
    fileId,
    {
      work_id: null,
      episode_id: null,
      match_state: 'manual',
      match_confidence: null,
      match_locked: 1,
      match_note: note ?? '用户解除绑定',
      updated_at: now(),
    },
    MATCH_COLUMNS,
  );
}

/** 锁定当前结果（确认并锁）。锁定后重扫不覆盖。 */
export function lockMatch(db: Db, fileId: number): boolean {
  return updateRow(
    db,
    'media_file',
    fileId,
    { match_locked: 1, match_state: 'manual', updated_at: now() },
    MATCH_COLUMNS,
  );
}

/**
 * 解锁 → 交还给自动匹配。
 *
 * ★ `match_state` 置 NULL：下次扫描会重新判定并重新写入状态，
 *   而不是继续挂着上一次（可能已经过时）的结论。
 */
export function unlockMatch(db: Db, fileId: number): boolean {
  return updateRow(
    db,
    'media_file',
    fileId,
    { match_locked: 0, match_state: null, updated_at: now() },
    MATCH_COLUMNS,
  );
}

// ------------------------------------------------------------------ 待确认队列

/**
 * 待确认队列 = `match_state IN ('fuzzy','conflict','unknown')`。
 *
 * ★ 不需要额外的"已读"标记：任何人工操作都会把状态改成 `manual`，条目自动出队。
 */
export function listReviewQueue(db: Db, limit = 200): MediaFileRow[] {
  return db
    .prepare(
      `SELECT * FROM media_file
        WHERE match_state IN ('fuzzy','conflict','unknown')
        ORDER BY
          CASE match_state WHEN 'conflict' THEN 0 WHEN 'unknown' THEN 1 ELSE 2 END,
          id
        LIMIT ?`,
    )
    .all(limit) as unknown as MediaFileRow[];
}

/** 队列计数（设置页 / 首页角标用） */
export function countReview(db: Db): {
  fuzzy: number; conflict: number; unknown: number; total: number;
} {
  const rows = db
    .prepare(
      `SELECT match_state AS s, COUNT(*) AS n FROM media_file
        WHERE match_state IN ('fuzzy','conflict','unknown')
        GROUP BY match_state`,
    )
    .all() as unknown as { s: string; n: number }[];

  const out = { fuzzy: 0, conflict: 0, unknown: 0, total: 0 };
  for (const r of rows) {
    const n = Number(r.n);
    if (r.s === 'fuzzy') out.fuzzy = n;
    else if (r.s === 'conflict') out.conflict = n;
    else if (r.s === 'unknown') out.unknown = n;
    out.total += n;
  }
  return out;
}

/** 某作品下所有已归类的文件（供主版本提名 / UI 版本列表） */
export function listMatchedFiles(db: Db, workId: number): MediaFileRow[] {
  return db
    .prepare('SELECT * FROM media_file WHERE work_id = ? ORDER BY id')
    .all(workId) as unknown as MediaFileRow[];
}
