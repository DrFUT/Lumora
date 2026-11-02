"""P0-only libmpv headless probe. It never writes Lumora data or controls the UI."""
import ctypes, json, os, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DLL = Path(os.environ.get('LUMORA_LIBMPV_DLL', ROOT/'deps/mpv-dev/libmpv-2.dll'))
MEDIA = os.environ.get('LUMORA_P0_MEDIA')
if not MEDIA:
    raise SystemExit('LUMORA_P0_MEDIA is required')

MPV_FORMAT_STRING, MPV_FORMAT_FLAG, MPV_FORMAT_INT64, MPV_FORMAT_DOUBLE = 1, 3, 4, 5
MPV_EVENT_NONE, MPV_EVENT_SHUTDOWN, MPV_EVENT_START_FILE, MPV_EVENT_FILE_LOADED = 0, 1, 6, 8
MPV_EVENT_END_FILE, MPV_EVENT_PROPERTY_CHANGE, MPV_EVENT_LOG_MESSAGE = 7, 16, 2
MPV_END_FILE_REASON_EOF, MPV_END_FILE_REASON_ERROR = 0, 4

class Event(ctypes.Structure):
    _fields_ = [('event_id', ctypes.c_int), ('error', ctypes.c_int), ('reply_userdata', ctypes.c_uint64), ('data', ctypes.c_void_p)]
class PropertyChange(ctypes.Structure):
    _fields_ = [('name', ctypes.c_char_p), ('format', ctypes.c_int), ('data', ctypes.c_void_p)]
class EndFile(ctypes.Structure):
    _fields_ = [('reason', ctypes.c_int), ('error', ctypes.c_int), ('playlist_entry_id', ctypes.c_int64), ('playlist_insert_id', ctypes.c_int64), ('playlist_insert_num_entries', ctypes.c_int)]

def main():
    local_media = not MEDIA.startswith(('http://', 'https://'))
    if local_media and not Path(MEDIA).is_file(): raise SystemExit(f'media does not exist: {MEDIA}')
    lib = ctypes.CDLL(str(DLL))
    lib.mpv_client_api_version.restype = ctypes.c_uint64
    lib.mpv_create.restype = ctypes.c_void_p
    lib.mpv_initialize.argtypes = [ctypes.c_void_p]; lib.mpv_initialize.restype = ctypes.c_int
    lib.mpv_set_option_string.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]; lib.mpv_set_option_string.restype = ctypes.c_int
    lib.mpv_command.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)]; lib.mpv_command.restype = ctypes.c_int
    lib.mpv_wait_event.argtypes = [ctypes.c_void_p, ctypes.c_double]; lib.mpv_wait_event.restype = ctypes.POINTER(Event)
    lib.mpv_get_property.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int, ctypes.c_void_p]; lib.mpv_get_property.restype = ctypes.c_int
    lib.mpv_free.argtypes = [ctypes.c_void_p]
    lib.mpv_observe_property.argtypes = [ctypes.c_void_p, ctypes.c_uint64, ctypes.c_char_p, ctypes.c_int]; lib.mpv_observe_property.restype = ctypes.c_int
    lib.mpv_terminate_destroy.argtypes = [ctypes.c_void_p]
    out = {'dll': str(DLL), 'media': str(Path(MEDIA)) if local_media else MEDIA, 'source': 'local_file' if local_media else 'http_stream', 'api_version': int(lib.mpv_client_api_version()), 'events': [], 'properties': {}}
    if local_media: out['media_size'] = Path(MEDIA).stat().st_size
    ctx = lib.mpv_create()
    if not ctx: raise RuntimeError('mpv_create returned null')
    try:
        for key, value in ((b'audio-client-name', b'lumora-p0-probe'), (b'vo', b'null'), (b'ao', b'null'), (b'hwdec', b'auto-safe'), (b'keep-open', b'yes')):
            rc = lib.mpv_set_option_string(ctx, key, value)
            if rc < 0: raise RuntimeError(f'mpv_set_option_string {key!r}: {rc}')
        rc = lib.mpv_initialize(ctx)
        if rc < 0: raise RuntimeError(f'mpv_initialize: {rc}')
        for prop in (b'track-list', b'duration', b'video-params/hw-pixelformat', b'video-params/primaries', b'video-params/gamma', b'video-format', b'width', b'height', b'pause', b'volume', b'time-pos'):
            lib.mpv_observe_property(ctx, len(out['events']) + 1, prop, MPV_FORMAT_DOUBLE if prop in (b'duration', b'volume', b'time-pos') else MPV_FORMAT_STRING)
        args = (ctypes.c_char_p * 3)(b'loadfile', os.fsencode(MEDIA), None)
        rc = lib.mpv_command(ctx, args)
        if rc < 0: raise RuntimeError(f'loadfile: {rc}')
        deadline = time.time() + 30
        while time.time() < deadline:
            evp = lib.mpv_wait_event(ctx, 0.5)
            if not evp: continue
            ev = evp.contents; out['events'].append({'id': ev.event_id, 'error': ev.error})
            if ev.event_id == MPV_EVENT_PROPERTY_CHANGE and ev.data:
                p = ctypes.cast(ev.data, ctypes.POINTER(PropertyChange)).contents
                name = (p.name or b'').decode(errors='replace')
                if p.format == MPV_FORMAT_DOUBLE: val = ctypes.cast(p.data, ctypes.POINTER(ctypes.c_double)).contents.value if p.data else None
                elif p.format == MPV_FORMAT_FLAG: val = bool(ctypes.cast(p.data, ctypes.POINTER(ctypes.c_int)).contents.value) if p.data else None
                elif p.format == MPV_FORMAT_INT64: val = int(ctypes.cast(p.data, ctypes.POINTER(ctypes.c_int64)).contents.value) if p.data else None
                elif p.format == MPV_FORMAT_STRING: val = ctypes.cast(p.data, ctypes.c_char_p).value.decode(errors='replace') if p.data else None
                else: val = f'format:{p.format}'
                out['properties'][name] = val
            if ev.event_id == MPV_EVENT_FILE_LOADED:
                out['file_loaded'] = True
                # Pull a small, deterministic capability snapshot after demux.
                for name, fmt, typ in ((b'duration', MPV_FORMAT_DOUBLE, ctypes.c_double), (b'time-pos', MPV_FORMAT_DOUBLE, ctypes.c_double), (b'width', MPV_FORMAT_INT64, ctypes.c_int64), (b'height', MPV_FORMAT_INT64, ctypes.c_int64), (b'seekable', MPV_FORMAT_FLAG, ctypes.c_int)):
                    value = typ()
                    if lib.mpv_get_property(ctx, name, fmt, ctypes.byref(value)) >= 0:
                        out['properties'][name.decode()] = bool(value.value) if fmt == MPV_FORMAT_FLAG else value.value
                # Exercise the P0 control surface against the same session.
                def command(*parts):
                    argv = (ctypes.c_char_p * (len(parts) + 1))(*(os.fsencode(p) for p in parts), None)
                    code = lib.mpv_command(ctx, argv)
                    out.setdefault('controls', []).append({'command': parts[0], 'code': code})
                    if code < 0: raise RuntimeError(f'command {parts[0]}: {code}')
                command('set', 'pause', 'yes')
                command('set', 'volume', '37')
                command('seek', '2', 'absolute')
                command('set', 'pause', 'no')
                out['controls_pass'] = all(row['code'] >= 0 for row in out['controls'])
                # Stop after successful demux/metadata acquisition; no long playback required for P0.
                break
            if ev.event_id == MPV_EVENT_END_FILE:
                data = ctypes.cast(ev.data, ctypes.POINTER(EndFile)).contents if ev.data else None
                out['end_file'] = {'reason': data.reason, 'error': data.error} if data else None
                break
        out['file_loaded'] = bool(out.get('file_loaded', False))
        out['pass'] = out['file_loaded'] and not any(e['id'] == MPV_EVENT_END_FILE and e['error'] for e in out['events'])
    finally:
        lib.mpv_terminate_destroy(ctx)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0 if out.get('pass') else 2

if __name__ == '__main__': raise SystemExit(main())
