"""Final closeout manifest; retain earlier evidence and narrow its interpretation."""
import datetime, hashlib, json, re
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
observation=ROOT/'evidence/local/av-observation-20261026T050229096'
harness=ROOT/'evidence/local/tauri-bridge-capabilities-20261026T050230-c05861'
licenses=ROOT/'evidence/local/license-review-20261026T050653'
paths=[
 ROOT/'reports/16-p1-final-scope-review.md',ROOT/'reports/17-distribution-obligations.md',
 ROOT/'evidence/manifests/closeout-source-audit-20261026.json',ROOT/'evidence/manifests/p1-targeted-20261026.json',
 observation/'human-and-image-review.json',observation/'result.json',observation/'runner.stdout.log',observation/'runner.stderr.log',
 *sorted(observation.glob('frame-*.png')),
 *[harness/name for name in ['request.json','frontend-result.json','open-result.json','engine-result.json','bridge-result.json','run-result.json','events.ndjson','setup.log','stdout.log','stderr.log','events.db']],
 *sorted(licenses.glob('*')),
 *sorted((ROOT/'evidence/local/license-reference-retry-20261026').glob('*')),
 *sorted((ROOT/'evidence/local/license-texts-20261026').glob('*')),
]
artifacts=[]
for path in paths:
 if not path.is_file():raise RuntimeError('EXPECTED_EVIDENCE_FILE_MISSING')
 artifacts.append({'path':str(path.relative_to(ROOT)),'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
run=json.loads((harness/'run-result.json').read_text(encoding='utf8'))
human=json.loads((observation/'human-and-image-review.json').read_text(encoding='utf8'))
license_result=json.loads((licenses/'result.json').read_text(encoding='utf8'))
index={'schemaVersion':1,'generated_at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'overall_status':'PARTIAL','p3_started':False,'release_clearance':'NOT CLEARED',
 'scope':'Final reports and lab evidence only; no Core/main-project/PotPlayer change, no app rebuild/version increment/package/archive/old-file cleanup',
 'basic_ui':{'status':'MISSING','evidence':'evidence/manifests/closeout-source-audit-20261026.json'},
 'audibility':human['audibility'],'visible_video':human['visible_video'],'subtitle_visibility':human['subtitle_visibility'],'hdr_actual_display':human['hdr_actual_display'],
 'automated_harness':{'status':run['status'],'acceptance_scope':'IPC/engine notifications/session/SQLite/replay/shutdown only; no visible video assertion','checks':run['checks'],'host_exit_code':run['harness_exit_code'],'session_id':run['bridge']['session_id']},
 'prior_results':'p1-targeted-20261026.json retained unchanged; prior playback PASS does not establish visible video or complete frontend controls',
 'license_metadata':{'locked_packages':len(license_result['cargo_packages']),'cached_metadata_missing':sum('metadata_status' in p for p in license_result['cargo_packages']),'target_linked_packages':'NOT DETERMINED; lock includes non-Windows/build/test entries','final_notice_bundle':'MISSING','exact_corresponding_source_bundle':'MISSING'},
 'remaining':['Visible Tauri video surface fails actual observation.','No complete frontend control panel or wired Core.control-to-real-engine route.','Subtitle visibility, actual HDR, audio device/channel/language correctness unverified.','Host/bridge external kill, long-run and long-stall tests still unverified.','401/404 remain generic ENGINE_PLAYBACK_FAILED; recovery explicit new session from start.','Distribution license/source/NOTICE/runtime obligations unclosed.'],
 'artifacts':artifacts}
target=ROOT/'evidence/manifests/p1-closeout-20261026.json';target.write_text(json.dumps(index,ensure_ascii=False,indent=2),encoding='utf8')
errors=[];link_count=0
for path in [ROOT/'README.md',*sorted((ROOT/'reports').glob('*.md'))]:
 for match in re.finditer(r'\]\(([^)]+)\)',path.read_text(encoding='utf8')):
  link=match.group(1)
  if '://' in link or link.startswith('#'):continue
  link_count+=1
  if not (path.parent/link.split('#')[0]).is_file():errors.append('MISSING_LINK:'+str(path.relative_to(ROOT))+':'+link)
for item in artifacts:
 if hashlib.sha256((ROOT/item['path']).read_bytes()).hexdigest()!=item['sha256']:errors.append('HASH_MISMATCH:'+item['path'])
assert run['status']=='PASS' and all(run['checks'].values()),'Narrow harness checks failed; must report separately'
assert human['visible_video']['status']=='FAIL','Do not erase actual visible-video failure'
verification={'schemaVersion':1,'scope':'Integrity and report references only; not a playback PASS','status':'PASS' if not errors else 'FAIL','artifact_hashes_checked':len(artifacts),'report_links_checked':link_count,'errors':errors,'manifest_sha256':hashlib.sha256(target.read_bytes()).hexdigest()}
(ROOT/'evidence/manifests/closeout-delivery-verification-20261026.json').write_text(json.dumps(verification,indent=2),encoding='utf8')
print(json.dumps({'manifest':str(target),'overall_status':index['overall_status'],'video':'FAIL','audio':'HUMAN_CONFIRMED_AUDIBLE','distribution':'NOT CLEARED','verification':verification},ensure_ascii=False,indent=2))
