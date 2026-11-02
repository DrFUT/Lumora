// Index explicit evidence only. Never traverse WebView profiles or secret files.
import {readFileSync,writeFileSync,readdirSync,existsSync,statSync} from 'node:fs';
import {resolve,relative,join} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'..'),local=resolve(root,'evidence/local');
const out=resolve(root,'evidence/manifests/p1-diagnostic-followup-20261028.json');
if(existsSync(out))throw new Error('INDEX_ALREADY_EXISTS_DO_NOT_OVERWRITE');
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const rel=path=>relative(root,path).replaceAll('\\','/');
const rows=[];const seen=new Set();
function add(path,category){path=resolve(root,path);if(!existsSync(path)||seen.has(path))return;seen.add(path);rows.push({path:rel(path),category,bytes:statSync(path).size,sha256:hash(path),...(path.endsWith('.png')?{distribution_scope:'local-only; screenshot requires separate visual review; may contain occluding desktop applications'}:{})});}
function directory(path,category){path=resolve(root,path);if(!existsSync(path))return;const r=relative(local,path);if(!r||r.startsWith('..'))throw new Error('EXPLICIT_LOCAL_FOLDER_REQUIRED');for(const entry of readdirSync(path,{withFileTypes:true})){if(entry.isFile()&&/\.(json|ndjson|log|png|pointer)$/.test(entry.name)&&!/(secret|credential|config)/i.test(entry.name))add(join(path,entry.name),category);}}
const nativeFolder=resolve(process.argv[2]);if(relative(local,nativeFolder).startsWith('..'))throw new Error('P1_FOLDER_REQUIRED');
const remoteFolder=process.argv[3]?resolve(process.argv[3]):null;
directory(nativeFolder,'current-native-soak');
for(const folder of ['soak-diagnosis-20261028T041804','production-history-audit-2026-10-28T04-16-26-890Z','interactive-native-soak-20261028T041406-9e95cd','interactive-native-soak-20261027T144016-ada8a6','interactive-native-soak-20261027T144341-6d3c99','interactive-native-soak-20261027T144713-773987'])directory(join(local,folder),'diagnosis-or-preserved-attempt');
for(const folder of ['interactive-soak-20261027T134326-a4d147','interactive-remote-observation-2026-10-28T04-55-14-366Z','interactive-remote-observation-20261028T045517-3f2547'])directory(join(local,folder),'preserved-original-failure');
add('evidence/local/followup-baseline-20261028/final-observed-process-release.json','final-resource-review');
add('README.md','latest-report-pointer');
if(remoteFolder){
 directory(remoteFolder,'current-interactive-remote');
 const result=JSON.parse(readFileSync(join(remoteFolder,'result.json'),'utf8'));
 if(result.interactive_evidence_directory)directory(result.interactive_evidence_directory,'interactive-remote-host');
}
for(const path of ['reports/22-long-stability-diagnostic-plan.md','reports/22a-native-soak-fixed-protocol-20261028.md','reports/23-long-stability-and-admission-diagnosis.md','reports/17-distribution-obligations.md','integration/EXACT-HISTORY-ADMISSION.md','probes/diagnose-soak-timeline.py','probes/native-soak-driver.mjs','probes/observe-player-mouse.py','probes/native-ui-input.ps1','probes/run-interactive.py','probes/production-history-audit.mjs','probes/summarize-native-soak.mjs','probes/interactive-remote-observation.mjs','probes/interactive-ui-driver.mjs','probes/index-diagnostic-followup.mjs','evidence/manifests/diagnostic-unit-integration-20261028.txt','evidence/local/followup-baseline-20261028/runtime-and-production-before.json'])add(path,'report-source-or-check');
const baseline=JSON.parse(readFileSync(resolve(root,'evidence/local/followup-baseline-20261028/runtime-and-production-before.json'),'utf8').replace(/^\uFEFF/,''));
const unchanged=baseline.files.map(file=>({path:file.path,before_sha256:file.sha256.toLowerCase(),after_sha256:hash(file.path),unchanged:file.sha256.toLowerCase()===hash(file.path)}));
const result={schemaVersion:1,at_utc:new Date().toISOString(),p1_status:'PARTIAL',p3:'NOT AUTHORIZED / NOT STARTED',distribution:'NOT CLEARED',source_scope:'player-p1 probes/reports/evidence only; no rebuild',runtime_and_reviewed_production_files_unchanged:unchanged.every(row=>row.unchanged),unchanged_files:unchanged,native_soak:JSON.parse(readFileSync(join(nativeFolder,'host-result.json'),'utf8')),native_soak_independent_review:existsSync(join(nativeFolder,'independent-summary.json'))?JSON.parse(readFileSync(join(nativeFolder,'independent-summary.json'),'utf8')):null,native_visual_review:JSON.parse(readFileSync(join(nativeFolder,'visual-review.json'),'utf8')),full_visual_soak:'PARTIAL; continuous visible video NOT VERIFIED',remote_result:remoteFolder?JSON.parse(readFileSync(join(remoteFolder,'result.json'),'utf8')):null,remote_human_observation:remoteFolder&&existsSync(join(remoteFolder,'human-observation.json'))?JSON.parse(readFileSync(join(remoteFolder,'human-observation.json'),'utf8')):null,evidence:rows,limits:['hashes establish file identity, not functional PASS','start and 5-minute captures are occluded; continuous visible presentation NOT VERIFIED','independent timing corrects previous unproven CDP/close causal claims','production history mapping remains BLOCKED','HDR/full tracks/2-hour soak/GPU load/production integration NOT VERIFIED','credential revocation NOT VERIFIED; no admin identity changed','baseline is a selected-file snapshot taken during this follow-up, not a complete original workspace snapshot']};
writeFileSync(out,JSON.stringify(result,null,2));console.log(JSON.stringify({index:out,files:rows.length,runtime_and_production_unchanged:result.runtime_and_reviewed_production_files_unchanged,p1:result.p1_status}));
