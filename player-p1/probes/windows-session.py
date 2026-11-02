"""Read-only session/token evidence; never dumps the environment or secrets."""
import ctypes, ctypes.wintypes as w, datetime, json, os, platform, sys
from pathlib import Path
kernel = ctypes.WinDLL('kernel32',use_last_error=True); user = ctypes.WinDLL('user32',use_last_error=True); advapi = ctypes.WinDLL('advapi32',use_last_error=True)
kernel.GetCurrentProcess.restype = w.HANDLE
advapi.OpenProcessToken.argtypes = [w.HANDLE,w.DWORD,ctypes.POINTER(w.HANDLE)]
advapi.GetTokenInformation.argtypes=[w.HANDLE,ctypes.c_int,w.LPVOID,w.DWORD,ctypes.POINTER(w.DWORD)]
advapi.IsTokenRestricted.argtypes=[w.HANDLE]; advapi.IsTokenRestricted.restype=w.BOOL
user.GetProcessWindowStation.restype=w.HANDLE; user.GetThreadDesktop.argtypes=[w.DWORD]; user.GetThreadDesktop.restype=w.HANDLE
user.GetUserObjectInformationW.argtypes=[w.HANDLE,ctypes.c_int,w.LPVOID,w.DWORD,ctypes.POINTER(w.DWORD)]
def object_name(handle):
    length=w.DWORD(); user.GetUserObjectInformationW(handle,2,None,0,ctypes.byref(length)); buffer=ctypes.create_unicode_buffer(max(1,length.value//2))
    return buffer.value if user.GetUserObjectInformationW(handle,2,buffer,ctypes.sizeof(buffer),ctypes.byref(length)) else {'winerror':ctypes.get_last_error()}
token=w.HANDLE(); out={'schemaVersion':1,'time':datetime.datetime.now(datetime.timezone.utc).isoformat(),'pid':os.getpid(),'windows':platform.platform(),'window_station':object_name(user.GetProcessWindowStation()),'desktop':object_name(user.GetThreadDesktop(kernel.GetCurrentThreadId()))}
session=w.DWORD(); kernel.ProcessIdToSessionId(os.getpid(),ctypes.byref(session)); out['session_id']=session.value
if advapi.OpenProcessToken(kernel.GetCurrentProcess(),8,ctypes.byref(token)):
    out['token_restricted']=bool(advapi.IsTokenRestricted(token))
    for name,index in [('elevation_type',18),('is_app_container',29),('is_elevated',20)]:
        value=w.DWORD(); returned=w.DWORD()
        out[name]=value.value if advapi.GetTokenInformation(token,index,ctypes.byref(value),ctypes.sizeof(value),ctypes.byref(returned)) else {'winerror':ctypes.get_last_error()}
    kernel.CloseHandle(token)
out['probes']={}
for target in [Path(__file__).resolve().parents[1]/'host/tauri-window/ui/index.html',Path('C:/Program Files (x86)/Microsoft/EdgeWebView/Application/155.0.4283.62/msedgewebview2.exe')]:
    try:
        with target.open('rb') as f: f.read(1)
        out['probes'][target.name]='readable'
    except OSError as exc: out['probes'][target.name]={'error':type(exc).__name__,'winerror':exc.winerror}
print(json.dumps(out,indent=2))
if len(sys.argv)>1: Path(sys.argv[1]).write_text(json.dumps(out,indent=2),encoding='utf-8')
