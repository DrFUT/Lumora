import {cpSync,mkdirSync,readdirSync,readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {resolve,join,relative,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';
export function stageFrontend(root=resolve(dirname(fileURLToPath(import.meta.url)),'..')) {
 root=resolve(root);const out=join(root,'.integration-dist');
 mkdirSync(out,{recursive:true});
 for(const name of ['prototype','jarvis']) {
  const source=join(root,name);if(lstatSync(source).isSymbolicLink())throw new Error('symlink_source_denied');
  cpSync(source,name==='prototype'?out:join(out,name),{recursive:true});
 }
 const index=join(out,'index.html');let html=readFileSync(index,'utf8');
 if(!html.includes('src="jarvis/embedded.js"'))html=html.replace('</body>','<script type="module" src="jarvis/embedded.js"></script>\n</body>');
 if(!html.includes('src="jarvis/embedded.js"'))throw new Error('missing_body');writeFileSync(index,html);
 const files=[];function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isSymbolicLink())throw new Error('symlink_asset_denied');if(e.isDirectory())walk(p);else if(e.name!=='asset-manifest.json')files.push({path:relative(out,p).replaceAll('\\','/'),sha256:createHash('sha256').update(readFileSync(p)).digest('hex')});}}walk(out);
 writeFileSync(join(out,'asset-manifest.json'),JSON.stringify({files:files.sort((a,b)=>a.path.localeCompare(b.path))},null,2)+'\n');return {out,count:files.length};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(stageFrontend());
