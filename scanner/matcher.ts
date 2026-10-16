/**
 * Matcher · 本地归并（★ 纯函数：不查网络、不刮削、不写库、不读库）
 *
 * 位置：扫描流水线第四层。输入 ParsedName + Work 索引，输出 MatchDecision。
 * 见 docs/SCAN_SYSTEM_DESIGN.md §5（S5 定稿 2026-09-26）。
 *
 * ★★ 职责边界（用户 2026-09-26 明确）
 *   ✅ 判断"这个文件属于哪个 Work / Season / Episode" → MatchDecision
 *   ❌ 网络搜索 · TMDB 匹配 · AI 识别 · 海报获取 —— 一个都不做（那是 Step 5）
 *
 * ★★ 四种结果（设计 §5.0）
 *   exact    精确命中 → 自动绑定
 *   fuzzy    模糊命中 → 自动绑定，但**必须**进待确认队列（这就是"猜"）
 *   conflict 冲突     → **不绑定**（多个候选无法消歧）
 *   unknown  无法判断 → **不绑定**（信息不足）
 *
 *   "不要自动猜错"的兑现：conflict / unknown 一律不给 workId / createWork，
 *   Importer 会保留该行原有的归属，什么都不改。
 *
 * ★ 本文件禁止 import 任何 IO 模块（fs / sqlite / fetch）。
 *   索引由调用方（Importer）预先建好传进来 —— 这样本文件能 100% 单测。
 */

import { matchKey } from '../repository/parser.ts';
import type { ContentKind, ParsedName } from '../repository/parser.ts';
import type {
  MatchDecision, MatchOutcome, MatchStrategy, WorkIndex, WorkRef,
} from '../repository/match.ts';

export type { MatchDecision, MatchOutcome, MatchStrategy, WorkRef, WorkIndex };

/** 已被用户锁定的既有绑定 —— Matcher 原样沿用，不做任何判断 */
export interface LockedBinding {
  workId: number | null;
  episodeId: number | null;
}

export interface MatchContext {
  /** 全库作品索引（由 repository/match.ts 的 loadWorkIndex 建好） */
  index: WorkIndex;
  /** 该行已被用户锁定 → 直接返回 manual/exact/1.0 */
  locked?: LockedBinding | null;
  /** 库的 content_kind：新建作品时的 kind 兜底 */
  libraryKind?: ContentKind | null;
  /** 同目录已绑定的 work id（directory 策略）。key = 目录相对路径 */
  dirBindings?: ReadonlyMap<string, readonly number[]> | null;
  /** 当前文件所在目录（配合 dirBindings） */
  dirPath?: string | null;
}

interface Verdict {
  outcome: MatchOutcome;
  strategy: MatchStrategy;
  confidence: number;
}

// ------------------------------------------------------------------ 主入口

/**
 * 单个文件的归并决策。
 *
 * 判定顺序（**优先级从高到低，不要重排**）：
 *   0 manual     用户锁过 → 原样沿用
 *   1 unparsed   解析失败 → unknown
 *   2 directory  同目录已绑定到同一归并键的作品
 *   3 title_year / title_only / year_near / create_new / ambiguous（见设计 §5.2）
 */
export function matchCandidate(parsed: ParsedName, ctx: MatchContext): MatchDecision {
  /* ---- 0. 用户锁：一个判断都不做 ---- */
  if (ctx.locked) {
    return {
      outcome: 'exact',
      strategy: 'manual',
      confidence: 1,
      workId: ctx.locked.workId,
      seasonNumber: null,
      episodeNumber: null,
      absoluteNumber: null,
      createWork: null,
      needsReview: false,
      reviewReason: null,
      candidates: [],
    };
  }

  /* ---- 1. 解析失败 ---- */
  const key = matchKey(parsed.cleanTitle);
  if (!key || parsed.confidence <= 0) {
    return finish(
      { outcome: 'unknown', strategy: 'unparsed', confidence: 0 },
      parsed,
      ctx,
      null,
      '文件名解析失败，无法判断归属',
    );
  }

  /* ---- 2. 归并键判定（设计 §5.2） ---- */
  const cands = ctx.index.byKey.get(key) ?? [];

  /* 2a. 库内无同名 → 新建。
     ★★ 这里**不能**用"同目录已绑定"兜底：一个平铺的电影目录里，
         第一部入库后目录就"有且只有一个作品"，第二部会被错误地并进去。 */
  if (cands.length === 0) {
    return finish(
      { outcome: 'exact', strategy: 'create_new', confidence: 0.8 },
      parsed,
      ctx,
      null,
      null,
    );
  }

  /* 2b. 唯一候选：按年份差判定 */
  if (cands.length === 1) {
    const only = cands[0]!;

    // 年份缺失或相等 → 不冲突
    if (parsed.year === null || only.year === null || parsed.year === only.year) {
      const byYear = parsed.year !== null && only.year === parsed.year;
      return finish(
        {
          outcome: 'exact',
          strategy: byYear ? 'title_year' : 'title_only',
          confidence: byYear ? 0.95 : 0.8,
        },
        parsed,
        ctx,
        only,
        null,
      );
    }

    const diff = Math.abs(parsed.year - only.year);
    // ★ 差 1：发行年 vs 制作年，值得归并，但**必须让人看一眼**
    if (diff === 1) {
      return finish(
        { outcome: 'fuzzy', strategy: 'year_near', confidence: 0.65 },
        parsed,
        ctx,
        only,
        `年份相差 1（库内 ${only.year}，文件 ${parsed.year}）`,
      );
    }
    // ★ 差 ≥2：大概率是另一部（同名重拍）→ 新建，绝不合并
    return finish(
      { outcome: 'exact', strategy: 'create_new', confidence: 0.75 },
      parsed,
      ctx,
      null,
      null,
    );
  }

  /* 2c. 多个候选：先靠年份消歧 */
  if (parsed.year !== null) {
    const hit = cands.filter((c) => c.year === parsed.year);
    if (hit.length === 1) {
      return finish(
        { outcome: 'exact', strategy: 'title_year', confidence: 0.9 },
        parsed,
        ctx,
        hit[0]!,
        null,
      );
    }
  }

  /* 2d. ★ 年份消歧不了 → 用同目录证据消歧（directory 策略的**唯一**用途）
     —— 例如 Dune 1984 / 2021 分别存放在各自目录里。 */
  const dirHit = pickDirectoryHit(ctx, cands);
  if (dirHit) {
    return finish(
      { outcome: 'exact', strategy: 'directory', confidence: 0.9 },
      parsed,
      ctx,
      dirHit,
      null,
    );
  }

  // ★★ 都消歧不了 → conflict。宁可显示"未归类"，也不能串片。
  return finish(
    { outcome: 'conflict', strategy: 'ambiguous', confidence: 0 },
    parsed,
    ctx,
    null,
    `归并键「${key}」下有 ${cands.length} 部作品，且无法用年份消歧`,
    cands.map((c) => c.id),
  );
}

// ------------------------------------------------------------------ 内部

/**
 * 收口：把"作品级结论"补上层集信息，并统一计算 needsReview。
 *
 * ★ 集号解析不出来时**不按目录字典序瞎排**（初版设计里的"兜底"已删除）——
 *   排错一集会导致后面所有集全错位，用户根本发现不了。
 */
function finish(
  verdict: Verdict,
  parsed: ParsedName,
  ctx: MatchContext,
  work: WorkRef | null,
  reason: string | null,
  candidates: number[] = [],
): MatchDecision {
  const kind = workKindOf(parsed, ctx, work);
  const isEpisodic = kind === 'series' || kind === 'anime';

  let seasonNumber: number | null = null;
  let episodeNumber: number | null = null;
  let absoluteNumber: number | null = null;

  if (isEpisodic) {
    seasonNumber = parsed.season ?? 1; // 动漫绝对集数无季概念 → Season 1
    absoluteNumber = parsed.absoluteEpisode;
    episodeNumber = parsed.episode ?? parsed.absoluteEpisode;
  }

  const needsReview =
    verdict.outcome === 'conflict' ||
    verdict.outcome === 'unknown' ||
    verdict.outcome === 'fuzzy' ||
    (isEpisodic && episodeNumber === null);

  let reviewReason = reason;
  if (isEpisodic && episodeNumber === null) {
    reviewReason = reviewReason
      ? `${reviewReason}；且未识别到集号`
      : '已归入作品，但未识别到集号（没有落到具体一集）';
  }

  return {
    outcome: verdict.outcome,
    strategy: verdict.strategy,
    confidence: verdict.confidence,
    workId: work?.id ?? null,
    seasonNumber,
    episodeNumber,
    absoluteNumber,
    createWork:
      work === null && verdict.strategy === 'create_new'
        ? { title: parsed.title, year: parsed.year, kind }
        : null,
    needsReview,
    reviewReason,
    candidates,
  };
}

/** 新建作品时用哪个 kind。复用既有作品时**以库里的为准**。 */
function workKindOf(
  parsed: ParsedName,
  ctx: MatchContext,
  work: WorkRef | null,
): WorkRef['kind'] {
  if (work) return work.kind;
  if (parsed.kindHint === 'series') return 'series';
  if (parsed.kindHint === 'anime') return 'anime';
  if (parsed.kindHint === 'movie') return 'movie';

  // 解析不出来 → 看库的先验；'mixed' 等无法映射的一律落 movie
  const k = ctx.libraryKind ?? null;
  return k === 'series' || k === 'anime' || k === 'documentary'
    || k === 'variety' || k === 'homevideo' || k === 'other'
    ? k
    : 'movie';
}

/**
 * directory 策略：同目录已有文件绑定到某作品，且该作品的归并键与本文件相同。
 *
 * ★★ 它**只**在"多个同名候选无法用年份消歧"时作为兜底证据使用
 *    （例如 Dune 1984 / 2021 各自存放在自己的目录里）。
 *
 *   绝对不能提前到"库内无同名"分支之前 ——
 *   平铺的电影目录下，第一部入库后目录就"有且只有一个作品"，
 *   第二部会被错误地并进去（同类错误见 git 历史里的 Dune 2021→1984）。
 *
 *   候选交集不唯一 → 不用（判定为 conflict）。
 */
function pickDirectoryHit(ctx: MatchContext, cands: readonly WorkRef[]): WorkRef | null {
  if (!ctx.dirBindings || !ctx.dirPath || cands.length === 0) return null;
  const bound = ctx.dirBindings.get(ctx.dirPath);
  if (!bound || bound.length === 0) return null;

  const hit = cands.filter((c) => bound.includes(c.id));
  return hit.length === 1 ? hit[0]! : null;
}
