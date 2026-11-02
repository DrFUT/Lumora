// PID alone is not an identity: Windows reuses it during long GUI acceptance runs.
export function ownedProcessSnapshot(known, snapshot) {
 const owned=new Map();
 for(const p of snapshot)if(known.has(p.ProcessId)){
  const birth=known.get(p.ProcessId);
  if(birth===null||birth===p.CreationDate){known.set(p.ProcessId,p.CreationDate);owned.set(p.ProcessId,p);}
 }
 for(let pass=0;pass<snapshot.length;pass++){
  let changed=false;
  for(const p of snapshot){
   const parent=owned.get(p.ParentProcessId);
   if(!owned.has(p.ProcessId)&&parent&&Date.parse(p.CreationDate)>=Date.parse(parent.CreationDate)){
    known.set(p.ProcessId,p.CreationDate);owned.set(p.ProcessId,p);changed=true;
   }
  }
  if(!changed)break;
 }
 return [...owned.values()];
}
