"""Read original evidence, retain a separate diagnosis; never edit old files."""
import datetime, hashlib, json, re
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
folder=ROOT/'evidence/local/interactive-soak-20261027T134326-a4d147'
out=ROOT/'evidence/local'/('soak-diagnosis-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S'))
out.mkdir()
def read(name):return json.loads((folder/name).read_text(encoding='utf8'))
samples=[json.loads(s) for s in (folder/'soak-samples.ndjson').read_text(encoding='utf8').splitlines() if s]
events=[json.loads(s) for s in (folder/'events.ndjson').read_text(encoding='utf8').splitlines() if s]
setup=[]
epoch=datetime.datetime(1601,1,1,tzinfo=datetime.timezone.utc)
for line in (folder/'setup.log').read_text(encoding='utf8').splitlines():
 m=re.search(r'intervals: (\d+)',line)
 if m:setup.append({'utc':(epoch+datetime.timedelta(microseconds=int(m[1])//10)).isoformat(),'line':line})
driver=read('ui-driver-result.json');engine=read('engine-result.json');host=read('host-result.json')
exit_time=next(v['utc'] for v in setup if 'run Exit received' in v['line'])
last_sample=datetime.datetime.fromisoformat(samples[-1]['at_utc'].replace('Z','+00:00'))
exit_dt=datetime.datetime.fromisoformat(exit_time)
result={
 'status':'PARTIAL', 'original_run_status':'FAIL', 'source_directory':str(folder),
 'created_at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
 'sample_count':len(samples),'sample_elapsed_sec':samples[-1]['elapsed_sec'],
 'rss_range_bytes':[min(s['total_rss'] for s in samples),max(s['total_rss'] for s in samples)],
 'handle_range':[min(s['total_handles'] for s in samples),max(s['total_handles'] for s in samples)],
 'all_sampled_windows_visible':all(s['window']['visible'] and not s['window']['iconic'] for s in samples),
 'all_sampled_mpv_windows_exist':all(sum(c['cls']=='mpv' for c in s['window']['children'])==1 for s in samples),
 'sample_positions':[{'at_utc':s['at_utc'],'elapsed':s['elapsed_sec'],'position':s['position']} for s in samples],
 'setup_timeline':setup,'last_events':events[-14:],
 'host_exit_utc':exit_time,'seconds_exit_after_last_sample':(exit_dt-last_sample).total_seconds(),
 'next_scheduled_poll_lower_bound_utc':(last_sample+datetime.timedelta(seconds=10)).isoformat(),
 'schedule_inference':'Current driver sleeps 10 seconds after sampling; Exit occurs before that next scheduled poll lower bound. No old CDP request timestamps were captured, so exact call/cleanup ordering is unproven.',
 'driver_failures':[v for v in driver['results'] if v['status']=='FAIL'],
 'driver_has_native_close_click':any(v.get('native_click')=='close' for v in driver['observations']),
 'frontend_close_evidence':any(i.get('control')=='close' for i in read('frontend-result.json')['interactions']),
 'engine':{'destroyed':engine.get('destroyed'),'file_loaded':engine.get('file_loaded'),'error_code':engine.get('error_code'),'end_file':engine.get('end_file'),'last_snapshot':engine.get('last_snapshot'),'last_command_actions':[v.get('action') for v in engine['commands'][-12:]]},
 'host_result':host,
 'conclusion':'No independent evidence of engine crash or frozen progress before host exit. Host exit initiator is UNKNOWN. CDP timeout may be a consequence of window exit. Prior assertion that CDP timeout caused driver close is withdrawn.',
 'not_verified':['CDP request/response timing at old failure','initiator of original host exit','per-frame presentation during old observation gap','1800-second old soak'],
 'files':[{'path':str(p.relative_to(ROOT)), 'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in [folder/n for n in ['soak-samples.ndjson','events.ndjson','setup.log','driver.stderr.log','ui-driver-result.json','engine-result.json','frontend-result.json','host-result.json']]]
}
(out/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'evidence_directory':str(out),'sample_count':len(samples),'exit_after_last_sample_sec':result['seconds_exit_after_last_sample'],'driver_close_click':result['driver_has_native_close_click'],'conclusion':result['conclusion']}))
