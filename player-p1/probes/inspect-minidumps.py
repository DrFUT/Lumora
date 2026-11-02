"""Extract only minidump header/exception/module metadata, never dump memory."""
import json, struct, datetime
from pathlib import Path, PureWindowsPath
ROOT=Path(__file__).resolve().parents[1]
def inspect(path):
    data=path.read_bytes()
    signature,version,count,directory,checksum,timestamp,flags=struct.unpack_from('<IIIIIIQ',data)
    out={'path':str(path.relative_to(ROOT)),'signature':hex(signature),'timestamp_utc':datetime.datetime.fromtimestamp(timestamp,datetime.timezone.utc).isoformat(),'streams':count}
    if signature!=0x504d444d: return {**out,'error':'invalid_signature'}
    streams={}
    for i in range(count):
        kind,size,rva=struct.unpack_from('<III',data,directory+i*12); streams[kind]=(size,rva)
    modules=[]
    if 4 in streams:
        _,rva=streams[4]; n,=struct.unpack_from('<I',data,rva)
        for i in range(n):
            start=rva+4+i*108
            base,size,_,_,name_rva=struct.unpack_from('<QIIII',data,start)
            name_bytes,=struct.unpack_from('<I',data,name_rva)
            name=data[name_rva+4:name_rva+4+name_bytes].decode('utf-16-le',errors='replace')
            modules.append({'base':base,'size':size,'name':PureWindowsPath(name).name})
    if 6 in streams:
        _,rva=streams[6]; thread,=struct.unpack_from('<I',data,rva); code,=struct.unpack_from('<I',data,rva+8); address,=struct.unpack_from('<Q',data,rva+24)
        module=next((m for m in modules if m['base']<=address<m['base']+m['size']),None)
        out['exception']={'thread_id':thread,'code':hex(code),'address':hex(address),'module':module['name'] if module else None,'module_offset':hex(address-module['base']) if module else None}
    out['analysis']='No symbols or stack analysis; exception metadata alone does not establish cause.'
    return out
results=[]
for path in (ROOT/'evidence/local').rglob('*.dmp'):
    try: results.append(inspect(path))
    except (OSError,struct.error,ValueError): results.append({'path':str(path.relative_to(ROOT)),'error':'invalid_or_unreadable_minidump'})
target=ROOT/'evidence/local/tauri-diagnostic-20261025/minidump-metadata.json'
target.write_text(json.dumps(results,indent=2),encoding='utf-8')
print(json.dumps([r for r in results if 'tauri-bridge-normal-20261025T041126' in r['path'] or 'main-thread' in r['path']],indent=2))
