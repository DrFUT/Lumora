/* UI/Jarvis business port. Library IDs in, app state out; no engine details. */
(function(root){
 'use strict';
 async function invoke(cmd,args,options){const result=await root.LUMORA.invokeSafe(cmd,args||{},options);if(!result.ok)throw Error(result.error?.message||'Playback unavailable');return result.data;}
 async function queryState(){return invoke('playback_status');}
 async function control(action,args){const state=await queryState();if(!state.session_id)throw Error('No active playback');return invoke('playback_control',{command:{schemaVersion:1,request_id:root.crypto.randomUUID(),session_id:state.session_id,action,args:args||{}}});}
 root.LumoraPlayback=Object.freeze({
  openMedia(selection){return invoke('play_launch',selection,{timeoutMs:60000});},queryState,
  async currentContext(){return (await queryState()).context||null;},
  play(){return control('play');},pause(){return control('pause');},stop(){return control('stop');},
  async seek(position){if(!Number.isFinite(position)||position<0)throw Error('Invalid seek position');return control('seek',{position_sec:position});}
 });
})(globalThis);
