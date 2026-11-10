// RECONSTRUCTED_FOR_CINEMA_UI_BASELINE — held keys own a session and serialized speed writes.
export function createHoldKeys({clock=globalThis,session,state,query,command,onError=()=>{},onBoost=()=>{}}){
 let active=null,tail=Promise.resolve(),disposed=false;
 function enqueue(fn){const result=tail.then(fn);tail=result.catch(error=>onError(error));return tail;}
 function clear(token){if(token?.timer!==null){clock.clearTimeout(token.timer);token.timer=null;}}
 function cancel(){const token=active;if(!token)return tail;active=null;token.canceled=true;clear(token);
  return enqueue(async()=>{if(token.sent&&session()===token.session){try{await command('setSpeed',{speed:token.original},token.session);}finally{onBoost(false);}}});
 }
 return {
  down(key,repeat=false){if(disposed||repeat||active||!['ArrowLeft','ArrowRight'].includes(key)||!session())return;const token={key,session:session(),timer:null,long:false,canceled:false,sent:false,original:null};active=token;
   token.timer=clock.setTimeout(()=>{token.timer=null;token.long=true;enqueue(async()=>{
    if(token.canceled||session()!==token.session||state()!=='playing')return;
    const snapshot=await query(token.session);
    if(token.canceled||session()!==token.session||snapshot.session_id!==token.session||state()!=='playing')return;
    const speed=snapshot.engine?.speed;if(!Number.isFinite(speed)||speed<=0)throw Error('无法读取原播放速度');
    token.original=speed;token.sent=true;await command('setSpeed',{speed:2},token.session);if(!token.canceled)onBoost(true);
   });},350);
  },
  up(key){const token=active;if(!token||token.key!==key)return tail;clear(token);if(token.long)return cancel();active=null;return enqueue(async()=>{if(!disposed&&session()===token.session)await command('seekBy',{delta:key==='ArrowLeft'?-5:5},token.session);});},
  cancel,
  get active(){return !!active;},
  async dispose(){if(disposed)return tail;disposed=true;await cancel();}
 };
}
