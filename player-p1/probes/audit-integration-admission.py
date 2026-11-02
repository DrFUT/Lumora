"""Read-only review of existing evidence; write a new, non-overwriting index only.

Does not launch the player, replay events, open SQLite, read credentials, rebuild,
or change application sources. Run from any directory with Python 3.11+.
"""
import datetime
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OLD = 'evidence/manifests/p1-video-repair-20261026.json'
REVIEW = 'reports/19-integration-admission-review.md'


def local(name):
    path = (ROOT / name).resolve()
    if not path.is_relative_to(ROOT):
        raise ValueError('REVIEW_PATH_OUTSIDE_PLAYER_P1')
    return path


def load(name):
    return json.loads(local(name).read_text(encoding='utf-8-sig'))


def item(name):
    path = local(name)
    with path.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    return {'path': path.relative_to(ROOT).as_posix(), 'bytes': path.stat().st_size, 'sha256': digest}


def compare(expected):
    if not local(expected['path']).is_file():
        return {'path': expected['path'], 'status': 'FAIL', 'reason': 'MISSING'}
    actual = item(expected['path'])
    ok = actual['sha256'] == expected['sha256'] and actual['bytes'] == expected['bytes']
    return {**actual, 'expected_sha256': expected['sha256'], 'status': 'PASS' if ok else 'FAIL'}


previous = load(OLD)
checks = {group: [compare(v) for v in previous[group]] for group in ['sources', 'reports', 'evidence_files']}
old_index = item(OLD)
previous_delivery = load('evidence/manifests/video-repair-delivery-verification-20261026.json')
index_unchanged = old_index['sha256'] == previous_delivery['manifest_sha256']
binary = compare(previous['current_binary'])

runs = {}
for key in ['final_controls', 'recovery_build_controls', 'missing', 'eof', 'helper_crash', 'host_kill']:
    folder = previous['runs'][key]['path']
    host = load(folder + '/host-result.json')
    launch = load(folder + '/launch.json')
    ui = load(folder + '/ui-driver-result.json')
    db = load(folder + '/database-audit.json')
    events = [json.loads(line) for line in local(folder + '/events.ndjson').read_text(encoding='utf8').splitlines() if line.strip()]
    frontend = load(folder + '/frontend-result.json')
    trusted = sorted({v['control'] for v in frontend.get('interactions', []) if v.get('trusted')})
    first = datetime.datetime.fromisoformat(events[0]['occurred_at'].replace('Z', '+00:00'))
    last = datetime.datetime.fromisoformat(events[-1]['occurred_at'].replace('Z', '+00:00'))
    runs[key] = {
        'path': folder, 'recorded_status': host['status'], 'host_exit_code': host['exit_code'],
        'binary_sha256': launch.get('binary_sha256'), 'event_count': len(events),
        'event_types': sorted({v['type'] for v in events}),
        'event_interval_seconds': (last-first).total_seconds(),
        'history_count': len(host['replay']['history']),
        'replay_recorded_status': host['replay']['status'],
        'database_audit_recorded_status': db['status'],
        'resource_release_recorded_status': host['resource_release_status'],
        'owned_pids': host['owned_processes'], 'trusted_controls_recorded': trusted,
        'ui_checks': ui['results'],
        'meaning': 'Review of existing evidence, not a new runtime or SQLite test',
    }

output_path = local('evidence/manifests/p1-admission-review-verified-20261027.json')
if output_path.exists():
    suffix = datetime.datetime.now(datetime.timezone.utc).strftime('%H%M%S%f')
    output_path = output_path.with_name(output_path.stem + '-' + suffix + output_path.suffix)
links = []
for link_target in re.findall(r'\]\(([^)]+)\)', local(REVIEW).read_text(encoding='utf8')):
    if '://' in link_target or link_target.startswith('#'):
        continue
    path = local(REVIEW).parent / link_target.split('#', 1)[0]
    self_reference = path.resolve() == output_path.resolve()
    links.append({'link': link_target, 'status': 'PASS' if path.exists() or self_reference else 'FAIL', 'generated_self_reference': self_reference})

failed = [v for group in checks.values() for v in group if v['status'] != 'PASS']
valid = not failed and index_unchanged and binary['status'] == 'PASS' and all(v['status'] == 'PASS' for v in links)
output = {
    'schemaVersion': 1,
    'review_date_local': '2026-10-27', 'timezone': 'Asia/Shanghai',
    'generated_at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'p1_status': 'PARTIAL', 'formal_user_rereview': 'PENDING',
    'p3_authorized': False, 'p3_started': False, 'release_clearance': 'NOT CLEARED',
    'admission_recommendation': 'Do not integrate the current harness directly; close G1-G6 and obtain explicit user authorization first.',
    'scope': 'New report, read-only audit script, and new index within player-p1 only. No playback, fault injection, code fix, build, version, packaging, upload, cleanup, or production database access.',
    'evidence_integrity_status': 'PASS' if valid else 'FAIL',
    'integrity_meaning': 'File identity and report-link checks only; not functional admission, new runtime testing, HDR acceptance, or distribution clearance.',
    'prior_index': {**old_index, 'matches_prior_delivery_digest': index_unchanged},
    'current_binary': binary, 'historical_file_checks': checks, 'historical_file_mismatches': failed,
    'review_artifacts': [item(REVIEW), item('probes/audit-integration-admission.py')],
    'initial_audit_tool_failure': {'file': item('evidence/manifests/p1-admission-review-20261027.json'), 'reason': 'Index self-link checked before index creation; all original hashes matched. Failure retained; this index handles self-reference explicitly.'},
    'report_links': links, 'reviewed_runs': runs,
    'runtime_tests_this_review': 'NOT RUN; historical 9 unit/contract and 5 integration passes retained without upgrading scope.',
    'visual_evidence_review': {
        'method': 'Reviewed original before/WRY-hidden/restored images and repaired final resize image.',
        'movie_visible': 'PASS: previously tested local sample/window',
        'default_chinese_subtitle_visible': 'PASS: inspected subtitle pixels',
        'human_feedback': {'verbatim': '看到了，也听到', 'file': 'evidence/local/interactive-controls-20261026T055754-ec0c9f/human-observation.json'},
        'whole_window_hide_show': 'NOT VERIFIED', 'minimize_restore': 'NOT VERIFIED',
    },
    'not_verified': ['Actual HDR display', 'Complete subtitle/audio switching', 'Real remote media through the new UI', 'Long-duration operation', 'Window hide/show and minimize/restore', 'Bridge-only termination and storage failure injection', 'Close player window while main application remains running'],
    'integration_gates': [
        {'id': 'G1', 'status': 'BLOCKED', 'condition': 'Window recovery evidence and window-scoped lifetime ownership'},
        {'id': 'G2', 'status': 'BLOCKED', 'condition': 'Layout/startup/storage error visibility and bridge-loss engine teardown'},
        {'id': 'G3', 'status': 'BLOCKED', 'condition': 'Precise Lumora media/history mapping and idempotence boundary'},
        {'id': 'G4', 'status': 'BLOCKED', 'condition': 'Real remote playback/seek/fault/reopen through new UI'},
        {'id': 'G5', 'status': 'BLOCKED', 'condition': 'Minimum sustained/repeated playback and long network stall evidence'},
        {'id': 'G6', 'status': 'BLOCKED', 'condition': 'Integration/runtime/security design and compatible license route'},
    ],
    'distribution_obligations': {k: 'NOT CLEARED' for k in ['Actual license mode', 'Complete target dependency list', 'License texts and NOTICE', 'Corresponding source and applicable relinking obligations', 'Runtime distribution plan']},
}
with output_path.open('x', encoding='utf8') as stream:
    json.dump(output, stream, ensure_ascii=False, indent=2)
print(json.dumps({'index': output_path.relative_to(ROOT).as_posix(), 'evidence_integrity': output['evidence_integrity_status'], 'verified_files': {g: len(v) for g, v in checks.items()}, 'report_links': len(links), 'mismatches': failed, 'prior_index_unchanged': index_unchanged, 'binary_unchanged': binary['status'], 'p1': 'PARTIAL', 'admission': 'G1-G6 BLOCKED', 'distribution': 'NOT CLEARED'}, ensure_ascii=False))
raise SystemExit(0 if valid else 2)
