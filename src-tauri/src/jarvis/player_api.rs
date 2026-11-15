//! Thin adapter to the existing Lumora playback_status/control/play_launch command bodies.
//! No player IPC registration, process, database, libmpv or HWND access here.
use serde_json::{Value,json};
use tauri::{Manager,Emitter};
pub struct LumoraPlayerAdapter<'a>(pub &'a tauri::AppHandle);
fn internal(app:&tauri::AppHandle)->bool{let paths=app.state::<crate::BridgePaths>();std::fs::read_to_string(&paths.player_config).ok().and_then(|s|serde_json::from_str::<Value>(&s).ok()).is_none_or(|v|v["backend"]!="potplayer")}
pub fn project(raw:&Value,internal:bool)->Value{
 let state=if !internal{"unavailable"}else{match raw["state"].as_str().unwrap_or("idle"){"opening"|"buffering"|"seeking"=>"loading",s @ ("idle"|"playing"|"paused"|"stopped"|"ended"|"error")=>s,_=>"unavailable"}};
 let number=|k:&str|if internal{raw["engine"][k].as_f64().filter(|x|x.is_finite()&&*x>=0.0)}else{None};
 json!({"available":internal&&state!="unavailable","playerType":if internal{"lumora-player"}else{"external"},"playbackState":state,"sessionId":if internal{raw["session_id"].clone()}else{Value::Null},"media":if internal{raw["media"].clone()}else{Value::Null},"position":number("position_sec"),"duration":number("duration_sec"),"volume":number("volume"),"muted":null,"error":if internal{raw["error"].clone()}else{json!({"code":"EXTERNAL_PLAYER_UNOBSERVABLE"})},"updatedAt":raw["updated_at"],"capabilities":{"query":internal,"pause":internal,"resume":internal,"stop":internal,"seek":internal,"setVolume":internal,"setMute":false}})
}
pub fn state(app:&tauri::AppHandle)->Value{project(&crate::playback_status(app.state()),internal(app))}
pub fn publish(app:&tauri::AppHandle,raw:&Value){
 if let Some(core)=app.try_state::<super::Core>(){if let Ok(i)=core.integration.lock(){let mut c=i.context.view(super::integration::millis());c["playback"]=project(raw,true);let _=app.emit("jarvis:context",c);}}
}
fn classify(error:&str)->&'static str{match error{"playback_control_timeout"|"native_playback_start_timeout"=>"outcome_unknown","stale_or_invalid_session"|"expected_session_changed"=>"stale_session","no_playback_session"|"playback_queue_full_or_closed"=>"player_unavailable",_=>"playback_failed"}}
fn verified(action:&str,args:&Value,raw:&Value)->bool{match action{"pause"=>raw["state"]=="paused"&&raw["engine"]["pause"]==true,"play"=>raw["state"]=="playing"&&raw["engine"]["pause"]==false,"stop"=>raw["state"]=="stopped","seek"=>raw["engine"]["position_sec"].as_f64().zip(args["position_sec"].as_f64()).is_some_and(|(a,b)|(a-b).abs()<2.0),"setVolume"=>raw["engine"]["volume"].as_f64().zip(args["volume"].as_f64()).is_some_and(|(a,b)|(a-b).abs()<0.5),_=>false}}
impl LumoraPlayerAdapter<'_>{
 pub fn get_state(&self)->Result<Value,String>{Ok(state(self.0))}
 pub async fn control(&self,action:&str,session:Option<&str>)->Result<Value,String>{self.control_args(action,session,json!({})).await}
 pub async fn control_args(&self,action:&str,session:Option<&str>,args:Value)->Result<Value,String>{
  if !internal(self.0){return Err("playback_api_unavailable".into())}
  let session=session.ok_or("player_unavailable")?;let action=if action=="resume"{"play"}else{action};
  let command=json!({"schemaVersion":1,"request_id":super::engine::unique_id("request"),"session_id":session,"action":action,"args":args});
  // Existing envelope requires a UUID; reuse OS UUID source already owned by Lumora.
  let mut command=command;command["request_id"]=json!(crate::lumora_player::request_uuid().map_err(|_|"playback_failed")?);
  crate::playback_control(self.0.state(),command).await.map_err(|e|classify(&e.message).to_string())?;
  let until=std::time::Instant::now()+std::time::Duration::from_secs(2);
  loop{let raw=crate::playback_status(self.0.state());if raw["session_id"]!=session{return Err("stale_session".into())}if verified(action,&args,&raw){return Ok(project(&raw,true))}if std::time::Instant::now()>=until{return Err("outcome_unknown".into())}tokio::time::sleep(std::time::Duration::from_millis(40)).await;}
 }
 pub async fn play(&self,id:&str,session:Option<&str>)->Result<Value,String>{
  if !internal(self.0){return Err("playback_api_unavailable".into())}
  let result=crate::play_launch(self.0.clone(),self.0.state(),self.0.state(),self.0.state(),Some(json!(id)),None,None,Some(json!({"sessionId":session}))).await.map_err(|e|if e.code=="not_found"{"not_found".into()}else{classify(&e.message).to_string()})?;
  let raw=crate::playback_status(self.0.state());if result["historySaved"]!=true||raw["session_id"]!=result["playback"]["session_id"]||raw["media"]["mediaId"]!=id{return Err("outcome_unknown".into())}Ok(project(&raw,true))
 }
}
#[cfg(test)] mod integration_tests {
 use super::*;
 #[test] fn raw_native_snapshot_preserves_actual_media_and_position(){let raw=json!({"state":"paused","session_id":"s","media":{"mediaId":"movie:8","title":"actual"},"engine":{"position_sec":12.5,"duration_sec":80.0,"volume":23.0},"updated_at":9});let v=project(&raw,true);assert_eq!(v["position"],12.5);assert_eq!(v["media"]["title"],"actual");assert_eq!(v["playbackState"],"paused");assert!(v["muted"].is_null());assert_eq!(v["capabilities"]["setMute"],false);}
 #[test] fn external_playback_never_invents_telemetry(){let v=project(&json!({"state":"playing","engine":{"position_sec":22}}),false);assert_eq!(v["available"],false);assert!(v["position"].is_null());}
 #[test] fn native_timeout_is_unknown_not_failed_success(){assert_eq!(classify("playback_control_timeout"),"outcome_unknown");assert_eq!(classify("stale_or_invalid_session"),"stale_session");}
 #[test] fn validates_real_control_result(){assert!(!verified("pause",&json!({}),&json!({"state":"playing","engine":{"pause":false}})));assert!(verified("seek",&json!({"position_sec":20}),&json!({"engine":{"position_sec":20.04}})));}
}
