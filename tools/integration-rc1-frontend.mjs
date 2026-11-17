import {cpSync,mkdirSync,readdirSync,readFileSync,writeFileSync,lstatSync,existsSync} from 'node:fs';
import {resolve,join,relative,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';
export function stageRcFrontend(root=resolve(dirname(fileURLToPath(import.meta.url)),'..')) {
 root=resolve(root);const out=join(root,'.integration-rc1-dist');
 if(existsSync(out))throw Error('existing_rc_frontend_preserved');
 mkdirSync(out,{recursive:true});
 const filter=source=>{if(lstatSync(source).isSymbolicLink())throw Error('symlink_asset_denied');return !/\.(test|spec)\.[cm]?[jt]sx?$/.test(source);};
 for(const name of ['prototype','jarvis'])cpSync(join(root,name),name==='prototype'?out:join(out,name),{recursive:true,filter});
 const index=join(out,'index.html');let html=readFileSync(index,'utf8');
 if(!html.includes('src="jarvis/embedded.js"'))html=html.replace('</body>','<script type="module" src="jarvis/embedded.js"></script>\n</body>');
 if(!html.includes('src="jarvis/embedded.js"'))throw Error('missing_body');writeFileSync(index,html);
 const files=[];function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isSymbolicLink())throw Error('symlink_asset_denied');if(e.isDirectory())walk(p);else files.push({path:relative(out,p).replaceAll('\\','/'),sha256:createHash('sha256').update(readFileSync(p)).digest('hex')});}}walk(out);
 writeFileSync(join(out,'asset-manifest.json'),JSON.stringify({files:files.sort((a,b)=>a.path.localeCompare(b.path))},null,2)+'\n');return {out,count:files.length};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(stageRcFrontend());
