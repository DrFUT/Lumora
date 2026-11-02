"""P1 local capability probe.

The probe records libmpv's observable metadata and control results. It cannot
prove that a listener heard audio or that a display actually entered HDR;
those fields intentionally stay MANUAL_REQUIRED until a human evidence run.
"""
import ctypes, json, os, sys, time
from pathlib import Path

MEDIA = os.environ.get('LUMORA_P1_MEDIA')
DLL = Path(os.environ.get('LUMORA_LIBMPV_DLL', Path(__file__).resolve().parents[2] / 'player-p0/deps/mpv-dev/libmpv-2.dll'))
OUT = Path(os.environ.get('LUMORA_P1_MEDIA_RESULT', Path(__file__).resolve().parents[1] / 'evidence/manifests/media-capabilities.json'))

class Event(ctypes.Structure):
    _fields_ = [('event_id', ctypes.c_int), ('error', ctypes.c_int), ('reply_userdata', ctypes.c_uint64), ('data', ctypes.c_void_p)]

def cmd(lib, ctx, *parts):
    values = [os.fsencode(p) for p in parts] + [None]
    argv = (ctypes.c_char_p * len(values))(*values)
    return int(lib.mpv_command(ctx, argv))

def prop(lib, ctx, name):
    value = lib.mpv_get_property_string(ctx, name.encode())
    return value.decode(errors='replace') if value else None

def main():
    out = {'schemaVersion': 1, 'probe': 'local-media-capabilities', 'status': 'NOT_VERIFIED', 'media': MEDIA, 'dll': str(DLL), 'checks': [], 'limitations': []}
    if not MEDIA or not Path(MEDIA).is_file():
        out['checks'].append({'name': 'media_file', 'status': 'BLOCKED', 'reason': 'LUMORA_P1_MEDIA must point to an existing local sample'})
        write(out); return 2
    if os.name != 'nt':
        out['checks'].append({'name': 'windows_libmpv', 'status': 'BLOCKED', 'reason': 'real Windows output/decode probe required'})
        write(out); return 2
    try: lib = ctypes.WinDLL(str(DLL))
    except Exception as exc:
        out['checks'].append({'name': 'libmpv_load', 'status': 'FAIL', 'reason': type(exc).__name__})
        write(out); return 2
    lib.mpv_create.restype = ctypes.c_void_p; lib.mpv_initialize.argtypes = [ctypes.c_void_p]; lib.mpv_initialize.restype = ctypes.c_int
    lib.mpv_set_option_string.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]; lib.mpv_set_option_string.restype = ctypes.c_int
    lib.mpv_command.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)]; lib.mpv_command.restype = ctypes.c_int
    lib.mpv_wait_event.argtypes = [ctypes.c_void_p, ctypes.c_double]; lib.mpv_wait_event.restype = ctypes.POINTER(Event)
    lib.mpv_get_property_string.argtypes = [ctypes.c_void_p, ctypes.c_char_p]; lib.mpv_get_property_string.restype = ctypes.c_char_p
    lib.mpv_terminate_destroy.argtypes = [ctypes.c_void_p]
    ctx = lib.mpv_create()
    if not ctx: out['checks'].append({'name': 'mpv_create', 'status': 'FAIL'}); write(out); return 2
    try:
        options = [(b'vo', b'gpu'), (b'gpu-api', b'd3d11'), (b'hwdec', b'auto-safe'), (b'ao', b'auto'), (b'keep-open', b'yes'), (b'audio-client-name', b'lumora-p1-capabilities')]
        option_results = [{'name': k.decode(), 'code': int(lib.mpv_set_option_string(ctx, k, v))} for k, v in options]
        init = int(lib.mpv_initialize(ctx)); load = cmd(lib, ctx, 'loadfile', MEDIA)
        loaded = False; deadline = time.time() + 30
        while time.time() < deadline:
            ev = lib.mpv_wait_event(ctx, 0.2)
            if ev and ev.contents.event_id == 8: loaded = True; break
        out['metadata'] = {name: prop(lib, ctx, name) for name in ('duration','width','height','video-format','video-params/hw-pixelformat','video-params/primaries','video-params/gamma','hwdec-current','audio-codec','audio-device','track-list/count','sid','aid')}
        count = 0
        try: count = int(out['metadata'].get('track-list/count') or 0)
        except ValueError: pass
        tracks = []
        for i in range(min(count, 32)):
            tracks.append({'id': prop(lib, ctx, f'track-list/{i}/id'), 'type': prop(lib, ctx, f'track-list/{i}/type'), 'lang': prop(lib, ctx, f'track-list/{i}/lang'), 'title': prop(lib, ctx, f'track-list/{i}/title')})
        out['tracks'] = tracks
        controls = {'pause': cmd(lib, ctx, 'set', 'pause', 'yes'), 'seek': cmd(lib, ctx, 'seek', '10', 'absolute'), 'volume': cmd(lib, ctx, 'set', 'volume', '35'), 'resume': cmd(lib, ctx, 'set', 'pause', 'no')}
        out['controls'] = controls
        out['checks'] += [
            {'name': 'file_loaded', 'status': 'OBSERVED' if loaded and init >= 0 and load >= 0 else 'FAIL', 'init_code': init, 'load_code': load},
            {'name': 'sound_output', 'status': 'MANUAL_REQUIRED', 'configured_audio_output': out['metadata'].get('audio-device'), 'reason': 'property/control evidence cannot prove a person heard output'},
            {'name': 'hardware_decode', 'status': 'OBSERVED' if out['metadata'].get('video-params/hw-pixelformat') else 'NOT_VERIFIED', 'hw_pixelformat': out['metadata'].get('video-params/hw-pixelformat'), 'hwdec_current': out['metadata'].get('hwdec-current')},
            {'name': 'hdr_display', 'status': 'MANUAL_REQUIRED', 'primaries': out['metadata'].get('video-params/primaries'), 'gamma': out['metadata'].get('video-params/gamma'), 'reason': 'display HDR mode requires an instrumented monitor or human confirmation'},
            {'name': 'subtitle_switch', 'status': 'OBSERVED' if any(t.get('type') == 'sub' for t in tracks) else 'NOT_VERIFIED', 'track_count': len(tracks)},
            {'name': 'audio_track_switch', 'status': 'OBSERVED' if sum(t.get('type') == 'audio' for t in tracks) > 1 else 'NOT_VERIFIED', 'audio_track_count': sum(t.get('type') == 'audio' for t in tracks)},
        ]
        out['status'] = 'PARTIAL' if loaded else 'FAIL'
        out['limitations'].append('OBSERVED metadata/control results do not establish subjective audio, display HDR, sustained 4K decode, or remote streaming.')
    finally: lib.mpv_terminate_destroy(ctx)
    write(out); return 0 if out['status'] in ('PARTIAL', 'PASS') else 2

def write(out):
    OUT.parent.mkdir(parents=True, exist_ok=True); OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding='utf-8'); print(json.dumps(out, ensure_ascii=False, indent=2))

if __name__ == '__main__': sys.exit(main())
