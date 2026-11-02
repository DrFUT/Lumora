// Build the existing P1 host as an integration runtime; never rebuild its engine.
import {readFile,writeFile,mkdir,copyFile,readdir} from 'node:fs/promises';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export async function buildPlayerRuntime(){
 const archive=join(root,'.rc-runtime/player-integration/versions');await mkdir(archive,{recursive:true});
 const sourceConfig=JSON.parse(await readFile(join(root,'player-p1/host/tauri-window/tauri.conf.json'),'utf8'));
 const versions=[sourceConfig.version,...await readdir(archive)];
 const staged=join(root,'staging/player-runtime/player/lumora-player.exe');
 const pe=spawnSync('powershell',['-NoProfile','-Command',"$p="+"'"+staged.replaceAll("'","''")+"'; if(Test-Path -LiteralPath $p){(Get-Item -LiteralPath $p).VersionInfo.ProductVersion}"],{encoding:'utf8',windowsHide:true});
 if(pe.status===0&&/^\d+\.\d+\.\d+$/.test(pe.stdout.trim()))versions.push(pe.stdout.trim());
 const ordered=versions.filter(v=>/^\d+\.\d+\.\d+$/.test(v)).sort((a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];});
 const next=ordered.at(-1).split('.').map(Number);next[2]++;const version=next.join('.');
 const output=join(archive,version);await mkdir(output); // Fail closed on an existing reserved version.
 const config=join(output,'tauri-integration.json');
 await writeFile(config,JSON.stringify({version,productName:'Lumora Player',identifier:'com.lumora.player.integration',bundle:{active:false}},null,2));
 const target=resolve(process.env.LUMORA_PLAYER_CARGO_TARGET||join(root,'.rc-runtime/player-integration/target'));
 const status=await new Promise((res,rej)=>{const child=spawn('cargo',['tauri','build','--debug','--no-bundle','--config',config],{cwd:join(root,'player-p1/host/tauri-window'),env:{...process.env,CARGO_TARGET_DIR:target},stdio:'inherit',windowsHide:true});child.once('error',rej);child.once('exit',res);});
 if(status!==0){await writeFile(join(output,'build.json'),JSON.stringify({version,status:'FAILED',exitCode:status}));throw Error('Integration player build failed');}
 const exe=join(output,'lumora-player.exe');await copyFile(join(target,'debug/lumora-player-p1-tauri.exe'),exe);
 const bytes=await readFile(exe),record={version,status:'BUILT',type:'local development integration runtime',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 await writeFile(join(output,'build.json'),JSON.stringify(record,null,2));return {exe,...record};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await buildPlayerRuntime()));
