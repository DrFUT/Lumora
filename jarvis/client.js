// Display-only client. Rust owns every durable state and pending request.
export const native=!!window.__TAURI_INTERNALS__;
export async function action(op,args={}) {
  if(!native) throw new Error('native_runtime_required');
  return window.__TAURI__.core.invoke(op==='chat'?'jarvis_chat':'jarvis_action',op==='chat'?args:{op,args});
}
export async function connect(render) {
  let revision=-1;
  const accept=s=>{if(s.revision>=revision){revision=s.revision;render(s);}};
  const off=await window.__TAURI__.event.listen('jarvis:changed',e=>accept(e.payload));
  accept(await action('snapshot'));
  addEventListener('beforeunload',off,{once:true});
  return off;
}
