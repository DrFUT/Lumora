"""Real local samples; track selection evidence is not perceptual acceptance."""
import argparse, datetime, hashlib, json, os, subprocess, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
base=Path(os.environ['USERPROFILE'])/'Videos'/'测试视频'
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S')
folder=ROOT/'evidence/local'/('local-capabilities-'+stamp);folder.mkdir(parents=True)
results=[]
parser=argparse.ArgumentParser();parser.add_argument('--sample',choices=['two-audio','hdr-multi-track']);args=parser.parse_args()
for sample,pattern in [('two-audio','*Dog.Day*.mkv'),('hdr-multi-track','*Wandering.Earth*.mkv')]:
    if args.sample and args.sample!=sample:continue
    matches=list(base.rglob(pattern))
    if len(matches)!=1:
        results.append({'sample':sample,'status':'BLOCKED','reason':'unique_sample_not_found'});continue
    media=matches[0]; digest=hashlib.sha256()
    with media.open('rb') as stream:
        while data:=stream.read(16*1024*1024):digest.update(data)
    pointer=folder/(sample+'.pointer')
    env={**os.environ,'LUMORA_P1_MEDIA':str(media),'LUMORA_P1_RUN_POINTER':str(pointer),'PYTHONIOENCODING':'utf-8'}
    for key in ['LUMORA_P1_PLAYBACK_URI','LUMORA_P1_CONTEXT_JSON']:env.pop(key,None)
    proc=subprocess.run([sys.executable,str(ROOT/'probes/run-tauri-bridge.py'),'--scenario','capabilities'],env=env,cwd=ROOT,capture_output=True,timeout=55)
    (folder/(sample+'-runner.stdout.log')).write_bytes(proc.stdout)
    (folder/(sample+'-runner.stderr.log')).write_bytes(proc.stderr)
    record={'sample':sample,'path':str(media),'bytes':media.stat().st_size,'sha256':digest.hexdigest(),'runner_exit':proc.returncode,'audibility':'NOT VERIFIED','hdr_actual_display':'NOT VERIFIED','track_perceptual_result':'NOT VERIFIED'}
    if pointer.is_file():
        run_path=Path(pointer.read_text(encoding='utf8'))/'run-result.json'
        if run_path.is_file():
            run=json.loads(run_path.read_text(encoding='utf8'));engine=run.get('engine') or {}
            record.update({'status':run['status'],'evidence_directory':str(run_path.parent),'track_control_observed':engine.get('track_control_observed'),'switches':engine.get('track_switches'),'properties':engine.get('properties'),'decoder_logs':engine.get('decoder_logs')})
    record.setdefault('status','FAIL');results.append(record)
    print(json.dumps({'sample':sample,'status':record['status'],'track_control_observed':record.get('track_control_observed')},ensure_ascii=False),flush=True)
    (folder/'result.json').write_text(json.dumps({'schemaVersion':1,'samples':results},ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'evidence_directory':str(folder)},ensure_ascii=False))
