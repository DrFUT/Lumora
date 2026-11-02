// Independent, read-only cross-check of a finished native-soak run.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,relative,join} from 'node:path';
const root=resolve(import.meta.dirname,'..'),folder=resolve(process.argv[2]);
if(relative(resolve(root,'evidence/local'),folder).startsWith('..'))throw new Error('P1_EVIDENCE_REQUIRED');
const samples=readFileSync(join(folder,'native-soak-samples.ndjson'),'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const events=readFileSync(join(folder,'events.ndjson'),'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const engine=JSON.parse(readFileSync(join(folder,'engine-result.json'),'utf8'));
const driver=JSON.parse(readFileSync(join(folder,'native-soak-result.json'),'utf8'));
const cleanup=JSON.parse(readFileSync(join(folder,'observer-cleanup.json'),'utf8'));
const detached=JSON.parse(readFileSync(join(folder,'cdp-detached.json'),'utf8'));
const host=JSON.parse(readFileSync(join(folder,'host-result.json'),'utf8'));
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const previous=samples.filter(v=>v.elapsed_sec>=1200&&v.elapsed_sec<1500),tail=samples.filter(v=>v.elapsed_sec>=1500);
const growth=(field)=>previous.length&&tail.length?median(tail.map(v=>v[field]))-median(previous.map(v=>v[field])):null;
const progress=events.filter(e=>e.type==='progress'&&Date.parse(e.occurred_at)>=Date.parse(detached.at_utc)&&Date.parse(e.occurred_at)<=Date.parse(cleanup.at_utc));
const deltas=samples.slice(1).map((s,i)=>({wall:s.elapsed_sec-samples[i].elapsed_sec,position:s.position-samples[i].position}));
const eventGaps=progress.slice(1).map((e,i)=>(Date.parse(e.occurred_at)-Date.parse(progress[i].occurred_at))/1000);
const data={status:'NOT VERIFIED',sample_count:samples.length,elapsed_sec:driver.elapsed_sec,cleanup,detached,
 rss_bytes:{min:Math.min(...samples.map(v=>v.total_rss)),max:Math.max(...samples.map(v=>v.total_rss)),median_growth_last_two_5min:growth('total_rss')},
 handles:{min:Math.min(...samples.map(v=>v.total_handles)),max:Math.max(...samples.map(v=>v.total_handles)),median_growth_last_two_5min:growth('total_handles')},
 position:{first:samples[0]?.position,last:samples.at(-1)?.position,first_engine_tail:engine.runtime_samples?.[0]?.position_sec,last_engine_tail:engine.runtime_samples?.at(-1)?.position_sec},
 max_sample_gap_sec:Math.max(0,...deltas.map(d=>d.wall)),max_progress_event_gap_sec:Math.max(0,...eventGaps),
 checks:{full_1800_seconds:driver.elapsed_sec>=1800,planned_cleanup:cleanup.reason==='planned_completion',raw_driver_pass:driver.status==='PASS',windows_observed:samples.every(s=>s.window.ok&&s.window.visible&&!s.window.iconic&&s.window.children.filter(c=>c.cls==='mpv').length===1),three_processes_observed:samples.every(s=>s.metrics.length===3&&s.metrics.every(v=>!v.exited)),rate_one_playback:deltas.every(d=>Math.abs(d.wall-d.position)<=3),sample_gap:samples.length>100&&deltas.every(d=>d.wall<=15),event_gap:progress.length>100&&eventGaps.every(d=>d<=15),no_terminal_during_observation:events.every(e=>!['ended','stopped','error'].includes(e.type)||Date.parse(e.occurred_at)>=Date.parse(cleanup.at_utc)),rss_ceiling:samples.every(s=>s.total_rss<=2*1024**3),rss_tail:growth('total_rss')!==null&&growth('total_rss')<=128*1024**2,handles_tail:growth('total_handles')!==null&&growth('total_handles')<=50,engine_destroyed:engine.destroyed===true,engine_error_absent:!engine.error_code,resource_release:host.resource_release_status==='PASS',replay:host.replay?.status==='PASS',db_audit:host.db_audit_status==='PASS'},
 limitations:['resource totals exclude shared WebView2/GPU and observer processes','event position is helper/Core output, not independent live mpv API polling','frame presentation requires separate screenshot/human review','no HDR display or 2-hour guarantee']};
data.status=Object.values(data.checks).every(Boolean)?'PASS':'FAIL';
writeFileSync(join(folder,'independent-summary.json'),JSON.stringify(data,null,2));
console.log(JSON.stringify(data));
