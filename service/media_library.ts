// Formal read-only media domain API. Never exports paths, source config or credentials.
import type {Db} from '../repository/db.ts';
import {getPlaybackFile} from '../repository/media_file.ts';
import * as A from './adapter.ts';
const keys=new Set(['id','query','kind','genre','limit','recent']);
export function validateMediaQuery(raw: unknown): Record<string,unknown> {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('validation_failed');
 const a=raw as Record<string,unknown>;
 if(Object.keys(a).some(k=>!keys.has(k)))throw new Error('validation_failed');
 for(const [k,max] of [['query',200],['genre',80]] as const)if(a[k]!==undefined&&(typeof a[k]!=='string'||(a[k] as string).length>max))throw new Error('validation_failed');
 if(a.kind!==undefined&&(typeof a.kind!=='string'||!Object.hasOwn(A.KIND_LABEL,a.kind)))throw new Error('validation_failed');
 if(a.limit!==undefined&&(!Number.isInteger(a.limit)||Number(a.limit)<1||Number(a.limit)>20))throw new Error('validation_failed');
 if(a.recent!==undefined&&!['added','played'].includes(String(a.recent)))throw new Error('validation_failed');
 if(a.id!==undefined&&(typeof a.id!=='string'||!A.parseWorkId(a.id)||!/^\w+:[1-9]\d{0,14}$/.test(a.id)||Object.keys(a).length!==1))throw new Error('validation_failed');
 if(a.recent!==undefined&&Object.keys(a).some(k=>!['recent','limit'].includes(k)))throw new Error('validation_failed');
 return a;
}
export function mediaProjection(db:Db,w:A.UiWork){
 const parsed=A.parseWorkId(w.id)!;
 const file=getPlaybackFile(db,parsed.id);
 return {id:w.id,title:w.title,kind:w.kind,year:w.year,overview:(w.overview||'').slice(0,2000),genres:w.genres,
  fileAvailability:!file?'unavailable':file.missing_since!=null?'missing':'catalogued'};
}
export function queryMediaLibrary(db:Db,args:Record<string,unknown>){
 const a=validateMediaQuery(args);
 if(a.id){const w=A.getWork(db,String(a.id));return {item:w?mediaProjection(db,w):null};}
 const limit=Number(a.limit||8);
 const works=a.recent?A.recentWorks(db,a.recent as 'added'|'played',limit):A.searchWorks(db,{query:String(a.query||''),kind:a.kind as string|undefined,genre:a.genre as string|undefined,limit});
 return {items:works.map(w=>mediaProjection(db,w)),limit,availability:'available',truncated:works.length===limit};
}
