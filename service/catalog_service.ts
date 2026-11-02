import { readFileSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Db } from '../repository/db.ts';
import * as A from './adapter.ts';
import { TmdbClient, TmdbError, project, type TmdbConfig, type TmdbCandidate, type TmdbProvider } from './tmdb_client.ts';

const emptyPresentation = { cast:[], stills:[], related:[], seasons:[], episodes:[], presentationCached:true };
function externalWork(c: TmdbCandidate, kind: 'movie'|'tv', client: TmdbProvider) {
  return { id:`tmdb:${kind}:${c.tmdbId}`, external:true, tmdbId:c.tmdbId, kind:kind==='tv'?'series':'movie',
    title:c.title, original:c.originalTitle, year:c.year, releaseDate:c.releaseDate, overview:c.overview,
    rating:c.voteAverage, runtime:c.runtimeMin, genres:c.genres, scrapeState:'confirmed',
    artwork:{poster:client.imageUrl(c.posterPath,'w500'),backdrop:client.imageUrl(c.backdropPath,'original')},
    progress:null, quality:null, palette:null, favorite:false, tagline:null, ...emptyPresentation };
}
function localId(db:Db, kind:'movie'|'tv', tmdbId:number):string|undefined {
  const kinds=kind==='movie'?['movie','documentary']:['series','anime','variety'];
  const row=db.prepare(`SELECT id,kind FROM work WHERE deleted_at IS NULL AND tmdb_id=? AND kind IN (${kinds.map(()=>'?').join(',')}) ORDER BY id LIMIT 1`).get(tmdbId,...kinds) as {id:number;kind:string}|undefined;
  return row?`${row.kind}:${row.id}`:undefined;
}

/** Rebuildable public metadata cache; no credentials, media files or schema changes. */
async function cached<T>(root:string|undefined,key:string,ttl:number,fetcher:()=>Promise<T>) {
  const file=root?join(root,'.catalog-cache',key+'.json'):null;
  let saved:{at:number;value:T}|undefined;
  try { if(file) {const text=readFileSync(file,'utf8');if(text.length<2_000_000) {const data=JSON.parse(text);if(Number.isFinite(data.at)&&data.at<=Date.now()&&data.value)saved=data;}} } catch {}
  if(saved && Date.now()-saved.at<ttl) return {value:saved.value,updatedAt:new Date(saved.at).toISOString(),stale:false};
  try {
    const value=await fetcher(), at=Date.now();
    if(file) {const temp=file+'.'+process.pid+'.tmp';try {mkdirSync(dirname(file),{recursive:true});writeFileSync(temp,JSON.stringify({at,value}));renameSync(temp,file);}catch {try{unlinkSync(temp);}catch{}}}
    return {value,updatedAt:new Date(at).toISOString(),stale:false};
  } catch(e) {
    if(saved && Date.now()-saved.at<7*86400000) return {value:saved.value,updatedAt:new Date(saved.at).toISOString(),stale:true};
    throw e;
  }
}

export async function browseCatalog(db:Db, request:Record<string,unknown>, cfg:TmdbConfig|TmdbProvider|null, dbPath?:string) {
  if(request.action==='recommendations') {
    const seeds=[...A.continueWorks(db,30),...A.albums(db).flatMap(a=>a.works)];
    const weights=new Map<string,number>();for(const w of seeds)for(const g of w.genres)weights.set(g,(weights.get(g)||0)+1);
    const seen=new Set(seeds.map(w=>w.id));
    const works=A.scopeWorks(db,'all').filter(w=>!seen.has(w.id)).map(w=>({w,affinity:w.genres.reduce((n,g)=>n+(weights.get(g)||0),0)}))
      .sort((a,b)=>b.affinity-a.affinity||(b.w.rating??0)-(a.w.rating??0)||a.w.id.localeCompare(b.w.id)).slice(0,20)
      .map(({w,affinity})=>({...w,recommendationReason:affinity?'根据观看与专辑偏好推荐':'从片库中精选'}));
    return {works,personalized:weights.size>0};
  }
  const action=request.action;
  if(!['trending','work','person'].includes(String(action))) throw new TypeError('不支持的目录操作');
  const id=Number(request.tmdbId),kind=request.kind;
  if(action!=='trending' && (!Number.isSafeInteger(id)||id<=0))throw new TypeError('无效的 TMDB ID');
  if(action==='work' && kind!=='movie'&&kind!=='tv')throw new TypeError('无效的作品类型');
  if(action==='work') {const local=localId(db,kind as 'movie'|'tv',id);if(local)return {work:A.getWork(db,local),source:'library'};}
  const client: TmdbProvider = cfg && typeof (cfg as TmdbProvider).searchMovie === 'function'
    ? cfg as TmdbProvider : new TmdbClient(cfg ?? { apiKey: '' });
  const root=dbPath&&dbPath!==':memory:'?dirname(dbPath):undefined;
  const key=action==='trending'?'trending-movie-week':`${action}-${action==='work'?kind+'-':''}${id}`;
  const result=await cached<any>(root,key,action==='trending'?3600000:86400000,async()=>{
    if(!client.isConfigured()) {
      throw new TmdbError(client.source === 'cloud' ? 'provider_not_configured' : 'no_api_key',
        client.source === 'cloud' ? '请先配置 Cloud TMDB 地址或登录 Cloud' : '请在设置中配置 TMDB，以获取实时热门和在线资料');
    }
    if(action==='trending') {
      const raw=await client.catalog('trending/movie/week');
      if(!Array.isArray(raw.results))throw new TmdbError('bad_response','热门榜单响应无效');
      const works=raw.results.filter((r:any)=>!r.adult).map((r:any)=>project('movie',r)).filter(Boolean).map((c:TmdbCandidate)=>externalWork(c,'movie',client));
      if(!works.length)throw new TmdbError('bad_response','热门榜单暂未返回影片');
      return {works};
    }
    if(action==='person') {
      const raw=await client.catalog(`person/${id}`,'combined_credits');
      if(raw.id!==id||!raw.name)throw new TmdbError('bad_response','演员资料响应无效');
      if(!raw.biography) {try{const english=await client.catalog(`person/${id}`,undefined,'en-US');raw.biography=english.biography;}catch{}}
      const unique=new Map<string,any>();
      for(const item of raw.combined_credits?.cast??[]) {
        if(item.adult||!['movie','tv'].includes(item.media_type))continue;
        const c=project(item.media_type,item);if(!c)continue;
        const w=externalWork(c,item.media_type,client);const prev=unique.get(w.id);
        unique.set(w.id,{...w,character:[prev?.character,item.character].filter(Boolean).join(' / '),popularity:Number(item.popularity)||0});
      }
      return {person:{id,name:raw.name,biography:raw.biography||'',birthday:raw.birthday,deathday:raw.deathday,placeOfBirth:raw.place_of_birth,
        department:raw.known_for_department,profile:client.imageUrl(raw.profile_path,'h632'),
        works:[...unique.values()].sort((a,b)=>b.popularity-a.popularity||(b.year??0)-(a.year??0)).slice(0,100)}};
    }
    const mediaKind=kind as 'movie'|'tv';
    const raw=await client.catalog(`${mediaKind}/${id}`,'credits,images');
    const c=project(mediaKind,raw);if(!c||c.tmdbId!==id)throw new TmdbError('bad_response','作品资料响应无效');
    const p=await client.presentation(mediaKind,id,[],raw);
    const w=externalWork(c,mediaKind,client);
    return {work:{...w,...p,artwork:{...w.artwork,logo:p.logo},tagline:raw.tagline||null}};
  });
  const value=structuredClone(result.value);
  const mapWork=(w:any)=>{const k=w.kind==='series'?'tv':'movie';const local=localId(db,k,w.tmdbId);return local?{...w,id:local,external:false}:w;};
  if(value.works)value.works=value.works.map(mapWork);
  if(value.person)value.person.works=value.person.works.map(mapWork);
  return {...value,source:'TMDB',updatedAt:result.updatedAt,stale:result.stale};
}
