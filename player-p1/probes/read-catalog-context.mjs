// Optional read-only source/library association. Never calls openDb (which
// can run migrations) and never selects source.config or credential tables.
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
const p=join(process.env.APPDATA,'com.mycinema.app','Lumora','database','lumora.db');
const db=new DatabaseSync(p,{readOnly:true});
try {
  const sources=db.prepare('SELECT id,kind,name FROM source').all();
  const libraries=db.prepare('SELECT id,source_id,name,root_path FROM library').all().map(row=>{
    if(typeof row.root_path==='string' && /^https?:/i.test(row.root_path)) {
      try { const u=new URL(row.root_path);row.root_path=u.origin+u.pathname; } catch { row.root_path='<invalid-url>'; }
    }
    return row;
  });
  const target=new URL('../evidence/local/catalog-context-20261025.json',import.meta.url);
  const media=db.prepare(`SELECT m.id AS media_file_id,m.source_id,m.library_id,m.work_id,m.rel_path,m.file_name,w.kind AS work_kind FROM media_file m LEFT JOIN work w ON w.id=m.work_id WHERE m.source_id IN (SELECT id FROM source WHERE kind='webdav') ORDER BY CASE WHEN m.file_name LIKE '%2160p%' THEN 0 ELSE 1 END,m.id LIMIT 12`).all();
  writeFileSync(target,JSON.stringify({schemaVersion:1,read_only:true,sources,libraries,media},null,2));
  console.log(JSON.stringify({read_only:true,source_count:sources.length,library_count:libraries.length}));
} finally { db.close(); }
