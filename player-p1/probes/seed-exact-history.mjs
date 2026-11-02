// All schema changes and fixture writes are confined to this new evidence DB.
import {openDb} from '../../repository/db.ts';
import {readFileSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {createHash} from 'node:crypto';
const folder=resolve(process.argv[2]),allowed=resolve(import.meta.dirname,'../evidence/local');
if(!relative(allowed,folder)||relative(allowed,folder).startsWith('..'))throw new Error('ISOLATED_FOLDER_REQUIRED');
const request=JSON.parse(readFileSync(resolve(folder,'request.json'),'utf8')),c=request.context;
const db=openDb({path:resolve(folder,'events.db')});
try{
 const now=Math.floor(Date.now()/1000);
 db.prepare('INSERT INTO source(id,kind,name,created_at,updated_at) VALUES(?,?,?,?,?)').run(901,'local','P1 isolated fixture',now,now);
 db.prepare('INSERT INTO library(id,source_id,name,root_path,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(901,901,'P1 isolated fixture','P1 fixture only',now,now);
 db.prepare('INSERT INTO work(id,kind,title,created_at,updated_at) VALUES(?,?,?,?,?)').run(c.work_id,c.work_kind,'P1 selected work',now,now);
 db.prepare('INSERT INTO work(id,kind,title,created_at,updated_at) VALUES(?,?,?,?,?)').run(c.work_id+10000,'movie','P1 other work',now,now);
 if(c.episode_id!=null)throw new Error('EPISODE_FIXTURE_NOT_CONFIGURED');
 const insert=db.prepare('INSERT INTO media_file(id,source_id,library_id,rel_path,file_name,work_id,is_primary,added_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)');
 insert.run(c.media_file_id+10000,901,901,'other-primary.mp4','other-primary.mp4',c.work_id,1,now,now);
 insert.run(c.media_file_id,901,901,'selected.mp4','selected.mp4',c.work_id,0,now,now);
 db.exec('CREATE TABLE p1_media_binding(media_file_id INTEGER PRIMARY KEY REFERENCES media_file(id),uri_sha256 TEXT NOT NULL)');
 db.prepare('INSERT INTO p1_media_binding VALUES(?,?)').run(c.media_file_id,createHash('sha256').update(request.location.uri).digest('hex'));
 console.log(JSON.stringify({schema_version:db.prepare('PRAGMA user_version').get().user_version,selected_media_id:c.media_file_id,selected_is_primary:false,isolated:true}));
}finally{db.close();}
