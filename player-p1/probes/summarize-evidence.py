"""Build a small reviewable index from actual final harness runs."""
import json, hashlib, datetime
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
selected={
 'normal':'tauri-bridge-normal-20261025T045746-5369c1',
 'restart':'tauri-bridge-normal-20261025T050405-f307de',
}
# Select the latest fully checked final runs for the other scenarios.
for scenario in ['eof','missing','crash']:
    paths=sorted((ROOT/'evidence/local').glob('tauri-bridge-'+scenario+'-*/run-result.json'))
    paths=[p for p in paths if json.loads(p.read_text(encoding='utf-8')).get('checks',{}).get('child_exit')]
    if paths: selected[scenario]=paths[-1].parent.name
index={'schemaVersion':1,'generated_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'player-p1 isolated debug harness; no production integration','runs':[]}
for scenario,folder in selected.items():
    path=ROOT/'evidence/local'/folder/'run-result.json'
    run=json.loads(path.read_text(encoding='utf-8'))
    engine=run.get('engine') or {}
    index['runs'].append({'scenario':scenario,'status':run['status'],'evidence':str(path.relative_to(ROOT)),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),
      'exit_code':run['harness_exit_code'],'timed_out':run['timed_out'],'checks':run['checks'],
      'session_id':run['bridge']['session_id'],'event_types':run['event_types'],'database_receipt_count':run['replay']['receipt_count'],'history_count':len(run['replay']['history'])})
    if scenario=='normal':
        index['local_media']={'sample_id':'local-4k-hevc-01','decoder_logs':engine.get('decoder_logs'),'runtime_samples':engine.get('runtime_samples'),
          'audio_actual_audibility':'NOT_VERIFIED','hdr_display':'NOT_VERIFIED','subtitle_switch':'NOT_VERIFIED','multi_audio_switch':'NOT_VERIFIED'}
def evidence(path):
    return {'path':str(path.relative_to(ROOT)),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

remote_path=ROOT/'evidence/local/remote-acceptance-2026-10-25T06-41-57-780Z/result.json'
remote=json.loads(remote_path.read_text(encoding='utf8'))
index['remote']={'status':remote['status'],'endpoint':'http://127.0.0.1:5244/dav/','service_version':'AList v3.63.0','source_id':4,'library_id':4,'work_id':8,'media_file_id':13,'evidence':evidence(remote_path),'http_checks':remote['http_checks'],'http':remote['http'],'runs':[],'server_side_credential_expiry':'NOT VERIFIED','automatic_same_session_recovery':'NOT VERIFIED','permission_error_classification':'generic ENGINE_PLAYBACK_FAILED only; no HTTP-specific business code'}
for number,record in enumerate(remote['runs']):
    folder=Path(record['evidence_directory']);run=json.loads((folder/'run-result.json').read_text(encoding='utf8'))
    item={'scenario':record['scenario'],'role':'explicit_reopen' if number==2 else record['scenario'],'status':run['status'],'checks':run['checks'],'session_id':run['bridge']['session_id'],'history_count':len(run['replay']['history']),'receipt_count':run['replay']['receipt_count'],'seek_results':run['engine'].get('remote_seeks'),'stream_truncated':run['engine'].get('stream_truncated'),'evidence':[evidence(folder/name) for name in ['run-result.json','engine-result.json','events.ndjson','frontend-result.json','setup.log']]}
    index['remote']['runs'].append(item)
capabilities=[('hdr-multi-track','local-capabilities-20261025T064725'),('two-audio','local-capabilities-20261025T065717')]
index['capabilities']=[]
for sample,folder in capabilities:
    path=ROOT/'evidence/local'/folder/'result.json';result=json.loads(path.read_text(encoding='utf8'))
    item=next(s for s in result['samples'] if s['sample']==sample)
    engine_path=Path(item['evidence_directory'])/'engine-result.json'
    index['capabilities'].append({'sample':sample,'harness_status':item['status'],'media_sha256':item['sha256'],'media_bytes':item['bytes'],'track_selection_observed':item['track_control_observed'],'switches':item['switches'],'actual_audibility':'NOT VERIFIED','actual_hdr_display':'NOT VERIFIED','subtitle_visual_result':'NOT VERIFIED','video_params':item['properties']['video-params'],'evidence':[evidence(path),evidence(engine_path),evidence(engine_path.parent/'run-result.json')]})
index['local_media']['subtitle_switch']='Selection changes observed on another real sample; visual result NOT VERIFIED'
index['local_media']['multi_audio_switch']='Selection changes observed on two real samples; audibility NOT VERIFIED'
index['local_media']['windows_hdr_enabled']='user confirmed; HDR content/display effect not verified'
index['dependency_inventory']=evidence(ROOT/'evidence/manifests/dependency-inventory-20261025.json')
index['regression']={'unit':{'passed':9,'evidence':evidence(ROOT/'evidence/manifests/remote-followup-unit-20261025.txt')},'integration':{'passed':5,'evidence':evidence(ROOT/'evidence/manifests/remote-followup-integration-20261025.txt')},'debug_rebuild':{'version':'0.0.1','type':'isolated dev only; no release/bundle','evidence':evidence(ROOT/'evidence/manifests/targeted-debug-rebuild-20261025.txt')}}
index['limitations']=['Ordinary Windows desktop only; restricted desktop remains blocked.','Known-duration truncated EOF guard lives in lab helper only; no Core or production integration changed.','No server permission revocation or true credential expiry tested.','No same-session automatic reconnect, long-duration playback, subjective audio/HDR/subtitle or distribution clearance.','First two-audio run closed early; exact reason unresolved, retained as FAIL.']
target=ROOT/'evidence/manifests/p1-targeted-20261026.json'; target.write_text(json.dumps(index,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'path':str(target),'runs':[(r['scenario'],r['status']) for r in index['runs']]},ensure_ascii=False,indent=2))
