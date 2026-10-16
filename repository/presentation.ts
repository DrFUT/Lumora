import type { Db } from './db.ts';
import { now } from './db.ts';

export interface Presentation {
  logo: string | null;
  cast: { tmdbId?: number; name: string; character: string; profile: string | null }[];
  stills: string[];
  related: { tmdbId: number; title: string; year: string; poster: string | null; id?: string }[];
  seasons: { number: number; name: string }[];
  episodes: { seasonNumber: number; episodeNumber: number; title: string; overview: string; still: string | null;
    runtime: number | null; id?: number; available?: boolean }[];
}

export function savePresentation(db: Db, workId: number, tmdbId: number, data: Presentation): void {
  db.prepare(`INSERT INTO work_presentation(work_id,tmdb_id,payload,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(work_id) DO UPDATE SET tmdb_id=excluded.tmdb_id,payload=excluded.payload,updated_at=excluded.updated_at`)
    .run(workId, tmdbId, JSON.stringify(data), now());
}

export function localSeasonNumbers(db: Db, workId: number): number[] {
  return (db.prepare('SELECT season_number AS n FROM season WHERE work_id=? ORDER BY season_number').all(workId) as unknown as {n:number}[]).map(s=>s.n);
}

export function readPresentation(db: Db, workId: number) {
  const row = db.prepare(`SELECT p.payload FROM work_presentation p JOIN work w ON w.id=p.work_id
    WHERE p.work_id=? AND w.tmdb_id=p.tmdb_id`).get(workId) as {payload:string} | undefined;
  let data: Presentation = {logo:null,cast:[],stills:[],related:[],seasons:[],episodes:[]};
  let cached = false;
  try { if (row) { data = JSON.parse(row.payload); cached = true; } } catch { /* Rebuildable cache. */ }
  const local = db.prepare(`SELECT e.id,e.episode_number AS episodeNumber,COALESCE(s.season_number,1) AS seasonNumber,
    e.title,e.overview,e.runtime_min AS runtime,a.remote_url AS still,
    EXISTS(SELECT 1 FROM media_file f WHERE f.work_id=e.work_id AND f.episode_id=e.id AND f.missing_since IS NULL) AS available
    FROM episode e LEFT JOIN season s ON s.id=e.season_id LEFT JOIN asset a ON a.id=e.still_asset_id
    WHERE e.work_id=? ORDER BY seasonNumber,e.episode_number`).all(workId) as unknown as Presentation['episodes'];
  const episodes = data.episodes.map(e=>({...e,available:false}));
  for (const e of local) {
    const index = episodes.findIndex(r=>r.seasonNumber===e.seasonNumber && r.episodeNumber===e.episodeNumber);
    const remote = index < 0 ? undefined : episodes[index];
    const merged = {...remote,...e,title:remote?.title || e.title || `第 ${e.episodeNumber} 集`,
      overview:remote?.overview || e.overview || '', runtime:e.runtime ?? remote?.runtime ?? null,
      still: e.still || remote?.still || null, available:Boolean(e.available)};
    if (index < 0) episodes.push(merged); else episodes[index] = merged;
  }
  episodes.sort((a,b)=>a.seasonNumber-b.seasonNumber || a.episodeNumber-b.episodeNumber);
  const seasons = [...data.seasons];
  for (const e of episodes) if (!seasons.some(s=>s.number===e.seasonNumber)) seasons.push({number:e.seasonNumber,name:e.seasonNumber===0?'特别篇':`第 ${e.seasonNumber} 季`});
  seasons.sort((a,b)=>a.number-b.number);
  const ids = data.related.map(w=>w.tmdbId);
  const works = ids.length ? db.prepare(`SELECT id,kind,tmdb_id FROM work WHERE deleted_at IS NULL AND kind IN ('movie','documentary') AND tmdb_id IN (${ids.map(()=>'?').join(',')})`).all(...ids) as unknown as {id:number;kind:string;tmdb_id:number}[] : [];
  return { presentationCached:cached && data.cast.every(p=>Number.isSafeInteger(p.tmdbId)), cast:data.cast, stills:data.stills, seasons, episodes,
    related:data.related.map(w=>{const local=works.find(r=>r.tmdb_id===w.tmdbId);return {...w,id:local?`${local.kind}:${local.id}`:undefined};}) };
}
