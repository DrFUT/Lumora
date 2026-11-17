import {readFileSync,readdirSync} from 'node:fs';import {resolve,join,relative} from 'node:path';import {createHash} from 'node:crypto';
const out=resolve('.integration-rc1-dist'),manifest=JSON.parse(readFileSync(join(out,'asset-manifest.json'),'utf8'));
const files=[];function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isSymbolicLink())throw Error('symlink');if(e.isDirectory())walk(p);else if(e.name!=='asset-manifest.json')files.push(relative(out,p).replaceAll('\\','/'));}}walk(out);
if(files.length!==manifest.files.length)throw Error('asset_count_changed');
for(const f of manifest.files)if(!files.includes(f.path)||createHash('sha256').update(readFileSync(join(out,f.path))).digest('hex')!==f.sha256)throw Error('asset_changed:'+f.path);
console.log('RC frontend manifest verified: '+files.length+' files, preserved without copying.');
