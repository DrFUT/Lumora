// Lab adapter against actual Lumora schema in an isolated DB. No production IPC.
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const hash=value=>createHash('sha256').update(value).digest('hex');
export function validateCatalog(db,context){
 const row=db.prepare('SELECT m.work_id,m.episode_id,w.kind FROM media_file m JOIN work w ON w.id=m.work_id WHERE m.id=?').get(context.media_file_id);
 if(!row||row.work_id!==context.work_id||row.kind!==context.work_kind||(row.episode_id??null)!==(context.episode_id??null))throw new Error('HISTORY_CONTEXT_MISMATCH');
}
export function validateExactRequest(path,request){
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  validateCatalog(db,request.context);
  const binding=db.prepare('SELECT uri_sha256 FROM p1_media_binding WHERE media_file_id=?').get(request.context.media_file_id);
  if(!binding||binding.uri_sha256!==hash(request.location.uri))throw new Error('MEDIA_LOCATION_MISMATCH');
 }finally{db.close();}
}
export function installProjection(db){
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='play_history'").get())throw new Error('ISOLATED_LUMORA_SCHEMA_REQUIRED');
 db.exec(`CREATE TABLE IF NOT EXISTS p1_history_projection(session_id TEXT PRIMARY KEY,history_id INTEGER NOT NULL REFERENCES play_history(id),work_id INTEGER NOT NULL,media_file_id INTEGER NOT NULL,played_at INTEGER NOT NULL)`);
}
export function projectStarted(db,event){
 validateCatalog(db,event.context);
 const c=event.context,played=event.payload.played_at;
 const previous=db.prepare('SELECT * FROM p1_history_projection WHERE session_id=?').get(event.session_id);
 if(previous){
  if(previous.work_id!==c.work_id||previous.media_file_id!==c.media_file_id||previous.played_at!==played)throw new Error('HISTORY_SESSION_CONFLICT');
  return;
 }
 const row=db.prepare('INSERT INTO play_history(media_file_id,work_id,episode_id,started_at,created_at) VALUES(?,?,?,?,?)').run(c.media_file_id,c.work_id,c.episode_id??null,played,Math.floor(Date.now()/1000));
 db.prepare('INSERT INTO p1_history_projection VALUES(?,?,?,?,?)').run(event.session_id,Number(row.lastInsertRowid),c.work_id,c.media_file_id,played);
}
