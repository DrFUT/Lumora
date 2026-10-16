/**
 * Scanner / Probe / Matcher 层统一出口（P9 Step 3 · S4 + S5）
 *
 * 分层：数据库 → Repository → **本层（枚举 / 探测 / 归并判断）** → Service → UI
 *
 * ★ Matcher（`matcher.ts`）是**纯函数**：只做"属于哪部作品"的判断，不写库。
 *   写库在 `repository/match.ts`（Importer）。两者不能合并 —— 合并后就无法脱离数据库单测。
 *
 * ★ 本层**不含** TMDB（刮削）与 UI 逻辑 —— Step 5 才碰 TMDB。
 */

export * from './types.ts';
export * from './provider.ts';
export * from './probe.ts';
export * from './pipeline.ts';
export { matchCandidate } from './matcher.ts';
export type { LockedBinding, MatchContext } from './matcher.ts';
