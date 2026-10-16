/**
 * Repository · season / episode（剧集层级）
 *
 * 0001 建了这两张表，但 Step 2 没给它们建 Repository —— Step 3 扫描要用，这里补上。
 *
 * ★ 幂等锚点（0002_scan.sql）：
 *     season : UNIQUE(work_id, season_number)        —— 0001 已有
 *     episode: UNIQUE(season_id, episode_number)     —— 0002 新增（G2，硬阻塞项）
 *
 * ★ 本文件只做数据访问。"属于哪一部剧 / 第几集"的判断在 Parser + Matcher，不在这里。
 */

import type { Db } from './db.ts';
import { insertRow, now, updateRow } from './db.ts';
import type { EpisodeRow, SeasonRow } from './types.ts';

// ------------------------------------------------------------------- season

export interface SeasonInput {
  work_id: number;
  season_number: number;
  name?: string | null;
  overview?: string | null;
  air_date?: string | null;
}

const SEASON_COLUMNS = ['work_id', 'season_number', 'name', 'overview', 'air_date'] as const;

export function insertSeason(db: Db, input: SeasonInput): number {
  const ts = now();
  return insertRow(db, 'season', { ...input, created_at: ts, updated_at: ts });
}

export function getSeason(
  db: Db,
  workId: number,
  seasonNumber: number,
): SeasonRow | null {
  return (
    (db
      .prepare('SELECT * FROM season WHERE work_id = ? AND season_number = ?')
      .get(workId, seasonNumber) as unknown as SeasonRow) ?? null
  );
}

export function listSeasons(db: Db, workId: number): SeasonRow[] {
  return db
    .prepare('SELECT * FROM season WHERE work_id = ? ORDER BY season_number')
    .all(workId) as unknown as SeasonRow[];
}

/** 幂等 upsert：已存在则更新，不存在则插入。@returns season.id */
export function upsertSeason(db: Db, input: SeasonInput): number {
  const existing = getSeason(db, input.work_id, input.season_number);
  if (existing) {
    updateRow(db, 'season', existing.id, { ...input, updated_at: now() }, SEASON_COLUMNS);
    return existing.id;
  }
  return insertSeason(db, input);
}

// ------------------------------------------------------------------ episode

export interface EpisodeInput {
  season_id: number | null;
  work_id: number;
  episode_number: number;
  absolute_number?: number | null;
  title?: string | null;
  overview?: string | null;
  air_date?: string | null;
  runtime_min?: number | null;
}

const EPISODE_COLUMNS = [
  'season_id', 'work_id', 'episode_number', 'absolute_number',
  'title', 'overview', 'air_date', 'runtime_min',
] as const;

export function insertEpisode(db: Db, input: EpisodeInput): number {
  const ts = now();
  return insertRow(db, 'episode', { ...input, created_at: ts, updated_at: ts });
}

/**
 * 按幂等锚点取一集。
 * ★ 依赖 0002 的 UNIQUE(season_id, episode_number) —— 没有它同一集会插出多行。
 */
export function getEpisode(
  db: Db,
  seasonId: number,
  episodeNumber: number,
): EpisodeRow | null {
  return (
    (db
      .prepare('SELECT * FROM episode WHERE season_id = ? AND episode_number = ?')
      .get(seasonId, episodeNumber) as unknown as EpisodeRow) ?? null
  );
}

export function listEpisodes(db: Db, seasonId: number): EpisodeRow[] {
  return db
    .prepare('SELECT * FROM episode WHERE season_id = ? ORDER BY episode_number')
    .all(seasonId) as unknown as EpisodeRow[];
}

export function listEpisodesByWork(db: Db, workId: number): EpisodeRow[] {
  return db
    .prepare('SELECT * FROM episode WHERE work_id = ? ORDER BY episode_number')
    .all(workId) as unknown as EpisodeRow[];
}

/** 幂等 upsert：已存在则更新，不存在则插入。@returns episode.id */
export function upsertEpisode(db: Db, input: EpisodeInput): number {
  if (input.season_id !== null) {
    const existing = getEpisode(db, input.season_id, input.episode_number);
    if (existing) {
      updateRow(db, 'episode', existing.id, { ...input, updated_at: now() }, EPISODE_COLUMNS);
      return existing.id;
    }
  }
  return insertEpisode(db, input);
}
