"""Read-only PE import inventory; no claim to complete redistribution clearance."""
import datetime, hashlib, json, struct
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
dll=ROOT.parent/'player-p0/deps/mpv-dev/libmpv-2.dll'
data=dll.read_bytes()
u16=lambda n:struct.unpack_from('<H',data,n)[0]
u32=lambda n:struct.unpack_from('<I',data,n)[0]
pe=u32(0x3c)
assert data[pe:pe+4]==b'PE\0\0'
optional=pe+24;magic=u16(optional)
assert magic==0x20b,'Expected PE32+ x64'
sections=[];start=optional+u16(pe+20)
for i in range(u16(pe+6)):
    off=start+i*40;sections.append((u32(off+12),max(u32(off+8),u32(off+16)),u32(off+20)))
def fileoff(rva):
    for va,size,raw in sections:
        if va<=rva<va+size:return raw+rva-va
    if rva<u32(optional+60):return rva
    raise ValueError('RVA_OUTSIDE_IMAGE')
def name(rva):
    off=fileoff(rva);return data[off:data.index(b'\0',off)].decode('ascii')
imports=[];delayed=[]
rva=u32(optional+112+8)
if rva:
    off=fileoff(rva)
    while any(data[off:off+20]):
        imports.append(name(u32(off+12)));off+=20
rva=u32(optional+112+13*8)
if rva:
    off=fileoff(rva)
    while any(data[off:off+32]):
        assert u32(off)&1,'Delay descriptor must use RVA'
        delayed.append(name(u32(off+4)));off+=32
archive=ROOT.parent/'player-p0/deps/mpv-dev-x86_64-20261021-git-e471496c56.7z'
out={'schemaVersion':1,'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source_url':'https://github.com/shinchiro/mpv-winbuild-cmake/releases/download/20261021/mpv-dev-x86_64-20261021-git-e471496c56.7z','dll':str(dll),'machine':hex(u16(pe+4)),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'archive_sha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'static_imports':sorted(imports),'delay_imports':sorted(delayed),'license':'NOT CLEARED: archive contains no license/NOTICE/source bundle; actual linked components need audit','limits':['Static imports exclude LoadLibrary dependencies and statically linked components.','Loaded modules are separately observed in actual helper engine-result.json.','No redistribution or release performed.']}
target=ROOT/'evidence/manifests/dependency-inventory-20261025.json';target.write_text(json.dumps(out,indent=2),encoding='utf8')
print(json.dumps({'evidence':str(target),'imports':len(imports),'delay_imports':len(delayed),'sha256':out['sha256']}))
