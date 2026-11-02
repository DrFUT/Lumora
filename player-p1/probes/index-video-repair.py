"""Index selected lab evidence; never reads credentials or production databases."""
import datetime, hashlib, json, re
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def read(path):return json.loads((ROOT/path).read_text(encoding='utf-8-sig'))
def hash_file(path):
 with path.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
def entry(path):
 path=Path(path);file=ROOT/path
 if not file.is_file():raise RuntimeError('MISSING_EVIDENCE '+str(path))
 return {'path':path.as_posix(),'bytes':file.stat().st_size,'sha256':hash_file(file)}
sources=['host/tauri-window/Cargo.toml','host/tauri-window/Cargo.lock','host/tauri-window/tauri.conf.json',
 'host/tauri-window/src/main.rs','host/tauri-window/src/video_surface.rs','host/tauri-window/src/interactive.rs','host/tauri-window/src/child_job.rs',
 'host/tauri-window/interactive-engine.py','host/tauri-window/interactive-bridge.mjs','host/tauri-window/mpv_event_helper.py',
 'host/tauri-window/ui/index.html','host/tauri-window/ui/player.mjs','host/tauri-window/ui/legacy-check.mjs',
 'probes/diagnose-video-layer.ps1','probes/observe-av.ps1','probes/run-interactive.py','probes/interactive-ui-driver.mjs','probes/native-ui-input.ps1','probes/audit-interactive-db.mjs','probes/index-video-repair.py']
runs={
 'final_controls':'interactive-controls-20261026T070024-2c2259',
 'recovery_build_controls':'interactive-controls-20261026T061316-97a6d4',
 'human_observed_controls':'interactive-controls-20261026T055754-ec0c9f',
 'missing':'interactive-missing-20261026T062102-23a519',
 'eof':'interactive-eof-20261026T062504-85b2f1',
 'helper_crash':'interactive-helper-crash-20261026T062950-19daf1',
 'host_kill':'interactive-host-kill-20261026T063333-3e59ae',
 'failed_volume_and_dpi':'interactive-controls-20261026T054759-f58fdb',
 'failed_foreground':'interactive-controls-20261026T055110-5e4624',
 'layer_causal_experiment':'video-layer-20261026T052438363',
 'failed_layer_capture':'video-layer-20261026T052326134',
 'no_frames_1':'av-observation-20261026T053326449',
 'no_frames_2':'av-observation-20261026T053525611',
}
files=[];summaries={}
for key,name in runs.items():
 path=Path('evidence/local')/name
 if not (ROOT/path).is_dir():raise RuntimeError('MISSING_RUN '+name)
 for file in sorted((ROOT/path).iterdir()):
  if file.is_file():files.append(entry(file.relative_to(ROOT)))
 summary={'path':path.as_posix()}
 if (ROOT/path/'host-result.json').exists():
  h=read(path/'host-result.json');summary.update({k:h.get(k) for k in ['status','exit_code','timed_out','resource_release_status','db_audit_status']})
  summary['event_count']=h.get('replay',{}).get('event_count');summary['history_count']=len(h.get('replay',{}).get('history',[]))
 if (ROOT/path/'launch.json').exists():summary['binary_sha256']=read(path/'launch.json').get('binary_sha256')
 if (ROOT/path/'ui-driver-result.json').exists():
  checks=read(path/'ui-driver-result.json')['results'];summary['ui_checks']=checks
  summary['ui_status']='PASS' if checks and all(c['status']=='PASS' for c in checks) else 'FAIL'
 summaries[key]=summary
for name in ['video-fix-unit-tests-20261026.txt','video-fix-integration-tests-20261026.txt','video-layout-debug-build-20261026.txt','interactive-debug-build-20261026.txt','interactive-lifecycle-debug-build-20261026.txt','interactive-recovery-debug-build-20261026.txt','interactive-final-debug-build-20261026.txt']:
 files.append(entry(Path('evidence/manifests')/name))
unchanged=[]
for source in read('evidence/manifests/closeout-source-audit-20261026.json')['sources']:
 if source['path'] in ['core/player-core.mjs','integration/event-receipt-store.mjs','host/tauri-window/bridge-host.mjs']:
  current=entry(source['path']);unchanged.append({'path':source['path'],'prior_sha256':source['sha256'],'current_sha256':current['sha256'],'status':'PASS' if current['sha256']==source['sha256'] else 'FAIL'})
reports=['README.md','reports/05-p1-results.md','reports/14-p1-targeted-results.md','reports/16-p1-final-scope-review.md','reports/17-distribution-obligations.md','reports/18-visible-video-and-controls.md']
manifest={
 'schemaVersion':1,'generated_at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
 'overall_status':'PARTIAL','p3_started':False,'release_clearance':'NOT CLEARED','version':'0.0.1',
 'scope':'Isolated player-p1 debug repair and lab evidence. No main-project/PotPlayer/production DB/version/release/archive/cleanup changes.',
 'visible_video':{'status':'PASS','root_cause':'Opaque full-area WRY WebView covers mpv sibling; reversible hide/restore experiment. Independent native video canvas and control strip fix it.','visual_review':'Actual movie and default Chinese subtitles inspected in repaired screenshots; human confirmed seeing and hearing.'},
 'basic_ui':{'status':'PASS','method':'Actual Win32 mouse/keyboard input; trusted browser events; CDP DOM/state reads. Negative IPC probes separately recorded.','manual_each_control':'NOT VERIFIED'},
 'media':{'audible_sound':'PASS: human confirmed this run','default_chinese_subtitle_visible':'PASS: inspected pixels','hdr_actual_display':'NOT VERIFIED','subtitle_switch_visual_comparison':'NOT VERIFIED','track_language_and_channel_correctness':'NOT VERIFIED'},
 'minimum_stability':{'status':'PASS','scope':['normal close','stop/reopen','missing media','seek-to-EOF','external helper termination','external host termination'],'forced_death_terminal_delivery':'NOT PROMISED','whole_film_and_soak':'NOT VERIFIED','webview_shared_process_cleanup':'NOT VERIFIED'},
 'remote_new_ui':'NOT VERIFIED; previous real AList transport/engine evidence retained',
 'restricted_webview_session':'BLOCKED',
 'build_note':'Fault regressions used recovery build. Final build changes only focused slider refresh; controls and IPC negative probes rerun. Each run hash remains explicit.',
 'current_binary':entry('out/tauri-target/debug/lumora-player-p1-tauri.exe'),
 'unchanged_source_checks':unchanged,'sources':[entry(p) for p in sources],
 'reports':[entry(p) for p in reports],'runs':summaries,'evidence_files':files,
 'tests':{'unit_contract':{'status':'PASS','count':9},'integration':{'status':'PASS','count':5}},
}
target=ROOT/'evidence/manifests/p1-video-repair-20261026.json'
target.write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')
missing=[];link_count=0
for name in reports:
 for link in re.findall(r'\]\(([^)]+)\)',(ROOT/name).read_text(encoding='utf8')):
  if '://' in link or link.startswith('#'):continue
  link_count+=1
  if not (ROOT/name).parent.joinpath(link.split('#')[0]).exists():missing.append({'report':name,'link':link})
required=['final_controls','recovery_build_controls','missing','eof','helper_crash','host_kill']
passed=not missing and all(v['status']=='PASS' for v in unchanged) and all(summaries[k]['status']=='PASS' for k in required)
verification={'schemaVersion':1,'status':'PASS' if passed else 'FAIL','meaning':'Selected evidence/source hashes, report links and recorded run outcomes; not new playback/HDR/distribution acceptance','source_count':len(sources),'evidence_file_count':len(files),'report_links_checked':link_count,'missing_links':missing,'unchanged_source_checks':unchanged,'current_binary_matches_final_run':manifest['current_binary']['sha256']==summaries['final_controls']['binary_sha256'],'manifest_sha256':hash_file(target)}
if not verification['current_binary_matches_final_run']:verification['status']='FAIL'
(ROOT/'evidence/manifests/video-repair-delivery-verification-20261026.json').write_text(json.dumps(verification,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(verification,ensure_ascii=False))
