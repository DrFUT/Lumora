import type { Db } from '../repository/db.ts';
import { tx } from '../repository/db.ts';
import { insertCollection, getCollection, listCollections, listCollectionItems, addCollectionItem,
  removeCollectionItem, updateCollection, softDeleteCollection } from '../repository/collection.ts';
import { getWork } from '../repository/work.ts';
import * as A from './adapter.ts';

class PersonalError extends Error {
  code: 'validation_failed' | 'not_found' | 'conflict';
  constructor(code: 'validation_failed' | 'not_found' | 'conflict', message: string) { super(message); this.code=code; }
}
const invalid = (message: string): never => { throw new PersonalError('validation_failed', message); };
function nameOf(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) invalid('专辑名称需为 1–80 个字符');
  return (value as string).trim();
}
function albumOf(db: Db, value: unknown) {
  const match = typeof value === 'string' && /^album:([1-9]\d*)$/.exec(value);
  if (!match) return invalid('专辑标识无效');
  const album = getCollection(db, Number(match[1]));
  if (!album || album.deleted_at !== null || album.owner !== 'user' || album.source !== 'manual' || album.channel_id !== null)
    throw new PersonalError('not_found', '专辑不存在');
  return album;
}
function worksOf(db: Db, value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 1000) return invalid('请选择 1–1000 部作品');
  return [...new Set(value)].map(id => {
    if (typeof id !== 'string' || !/^[a-z]+:[1-9]\d*$/.test(id)) return invalid('作品标识无效');
    const parsed = A.parseWorkId(id), work = parsed && getWork(db, parsed.id);
    if (!work || work.deleted_at !== null || work.kind !== parsed!.kind) throw new PersonalError('not_found', '所选作品已不在媒体库中');
    return work;
  });
}
function project(db: Db, album: ReturnType<typeof albumOf>, full = false) {
  const rows = db.prepare(`SELECT w.id,w.kind FROM collection_item ci JOIN work w ON w.id=ci.work_id
    WHERE ci.collection_id=? AND w.deleted_at IS NULL ORDER BY ci.sort_order,ci.work_id`).all(album.id) as {id:number;kind:string}[];
  const visibleIds=(full?rows:rows.slice(0,4)).map(w=>`${w.kind}:${w.id}`);
  const works=A.getWorks(db,visibleIds);
  let cover:string|null=null;
  if (album.cover_asset_id !== null) {
    const coverRow=db.prepare(`SELECT w.id,w.kind FROM collection_item ci JOIN work w ON w.id=ci.work_id
      WHERE ci.collection_id=? AND w.poster_asset_id=? AND w.deleted_at IS NULL LIMIT 1`).get(album.id,album.cover_asset_id) as {id:number;kind:string}|undefined;
    if (coverRow) cover=A.getWorks(db,[`${coverRow.kind}:${coverRow.id}`])[0]?.artwork.poster ?? null;
  }
  return {id:`album:${album.id}`,title:album.name,count:rows.length,updatedAt:album.updated_at,cover,
    works,coverAssetId:album.cover_asset_id};
}

export function personalLibrary(db: Db, raw: unknown) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid('请求无效');
    const r = raw as Record<string,unknown>;
    if (r.action === 'search') {
      if (typeof r.query !== 'string' || r.query.length > 200) return invalid('搜索词需为 0–200 个字符');
      const normalize = (value: unknown) => String(value ?? '').normalize('NFKC').trim().toLocaleLowerCase('zh-CN');
      const q = normalize(r.query), offset = r.offset ?? 0;
      if (!Number.isSafeInteger(offset) || Number(offset) < 0) return invalid('分页参数无效');
      db.function('lumora_search_text', { deterministic: true }, normalize);
      const rows = db.prepare(`SELECT id,kind FROM work WHERE deleted_at IS NULL AND
        (instr(lumora_search_text(title),@q)>0 OR instr(lumora_search_text(original_title),@q)>0
          OR instr(lumora_search_text(overview),@q)>0 OR @q='')
        ORDER BY CASE WHEN lumora_search_text(title)=@q THEN 0
          WHEN instr(lumora_search_text(title),@q)=1 THEN 1
          WHEN instr(lumora_search_text(title),@q)>0 THEN 2 ELSE 3 END, title,id
        LIMIT 61 OFFSET @offset`).all({q,offset:Number(offset)}) as {id:number;kind:string}[];
      return {ok:true as const,data:{works:A.getWorks(db,rows.slice(0,60).map(w=>`${w.kind}:${w.id}`)),hasMore:rows.length>60}};
    }
    if (r.action==='candidates') {
      const q=typeof r.query==='string'?r.query.trim().slice(0,100):'', offset=r.offset??0;
      if(!Number.isSafeInteger(offset)||Number(offset)<0) return invalid('分页参数无效');
      const rows=db.prepare(`SELECT id,kind FROM work WHERE deleted_at IS NULL AND
        (instr(lower(title),lower(?))>0 OR instr(lower(coalesce(original_title,'')),lower(?))>0)
        ORDER BY title,id LIMIT 61 OFFSET ?`).all(q,q,Number(offset)) as {id:number;kind:string}[];
      return {ok:true as const,data:{works:A.getWorks(db,rows.slice(0,60).map(w=>`${w.kind}:${w.id}`)),hasMore:rows.length>60}};
    }
    if (r.action === 'history') {
      const offset = r.offset ?? 0, limit = r.limit ?? 40;
      if (!Number.isSafeInteger(offset) || Number(offset)<0 || !Number.isInteger(limit) || Number(limit)<1 || Number(limit)>100) return invalid('历史分页参数无效');
      const rows = db.prepare(`SELECT h.*,w.kind,s.season_number,e.episode_number FROM play_history h
        JOIN work w ON w.id=h.work_id LEFT JOIN episode e ON e.id=h.episode_id LEFT JOIN season s ON s.id=e.season_id
        WHERE w.deleted_at IS NULL ORDER BY h.started_at DESC,h.id DESC LIMIT ? OFFSET ?`).all(Number(limit)+1,Number(offset)) as any[];
      const slice=rows.slice(0,Number(limit));
      const works=new Map(A.getWorks(db,slice.map(r=>`${r.kind}:${r.work_id}`)).map(w=>[w.id,w]));
      return {ok:true as const,data:{entries:slice.map(row=>({id:row.id,work:works.get(`${row.kind}:${row.work_id}`),
        startedAt:row.started_at,position:row.position_to??row.position_from,duration:row.duration_sec,completed:!!row.completed,
        episodeId:row.episode_id,episode:row.episode_number == null?null:A.episodeLabel(row.season_number,row.episode_number)})).filter(e=>e.work),hasMore:rows.length>Number(limit)}};
    }
    if (r.action === 'list') return {ok:true as const,data:{albums:listCollections(db,{owner:'user'})
      .filter(a=>a.source==='manual'&&a.channel_id===null).map(a=>project(db,a))}};
    if (r.action === 'create') {
      const title=nameOf(r.title), works=r.workIds===undefined?[]:worksOf(db,r.workIds);
      const id=tx(db,()=>{
        const id=insertCollection(db,{name:title,source:'manual',owner:'user',type:'list',channel_id:null,layout:'grid'});
        works.forEach((w,i)=>addCollectionItem(db,id,w.id,i)); return id;
      });
      return {ok:true as const,data:{album:project(db,albumOf(db,`album:${id}`),true)}};
    }
    const album=albumOf(db,r.id);
    if (r.action==='get') return {ok:true as const,data:{album:project(db,album,true)}};
    if (r.action==='rename') updateCollection(db,album.id,{name:nameOf(r.title)});
    else if (r.action==='delete') softDeleteCollection(db,album.id);
    else if (r.action==='cover') {
      const requested=r.coverWorkId;
      if (requested===null || requested===undefined || requested==='') {
        updateCollection(db,album.id,{cover_asset_id:null,cover_mode:'collage'});
      } else {
        if (typeof requested!=='string' || !/^[a-z]+:[1-9]\d*$/.test(requested)) return invalid('封面作品标识无效');
        const parsed=A.parseWorkId(requested);
        if (!parsed) return invalid('封面作品标识无效');
        const member=db.prepare(`SELECT w.poster_asset_id FROM collection_item ci JOIN work w ON w.id=ci.work_id
          WHERE ci.collection_id=? AND w.id=? AND w.kind=? AND w.deleted_at IS NULL`).get(album.id,parsed!.id,parsed!.kind) as {poster_asset_id:number|null}|undefined;
        if (!member) throw new PersonalError('not_found','该作品不在专辑中');
        if (!member.poster_asset_id) throw new PersonalError('validation_failed','该作品暂无海报，无法设置封面');
        updateCollection(db,album.id,{cover_asset_id:member.poster_asset_id,cover_mode:'custom'});
      }
    } else if (r.action==='add' || r.action==='remove') {
      const works=worksOf(db,r.workIds);
      tx(db,()=>{
        const existing=listCollectionItems(db,album.id), ids=new Set(existing.map(i=>i.work_id));
        let order=Math.max(-1,...existing.map(i=>i.sort_order))+1;
        for(const work of works) {
          if(r.action==='remove') removeCollectionItem(db,album.id,work.id);
          else if(!ids.has(work.id)) {addCollectionItem(db,album.id,work.id,order++);ids.add(work.id);}
        }
        updateCollection(db,album.id,{});
      });
    } else return invalid('不支持的专辑操作');
    return {ok:true as const,data:r.action==='delete'?{deleted:true}:{album:project(db,albumOf(db,r.id),true)}};
  } catch(error) {
    if (error instanceof PersonalError) return {ok:false as const,error:{code:error.code,message:error.message}};
    throw error;
  }
}
