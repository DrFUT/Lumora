use super::{capabilities::{self,Task},engine,integration,mutate,player_api::LumoraPlayerAdapter,Core};
use serde_json::{json,Value};
use tauri::{Manager,Emitter};
use futures_util::future::{AbortHandle,Abortable};
use std::time::Duration;
pub fn cancel_tasks(s:&mut super::model::Snapshot){
 for t in &mut s.tasks{if t.status=="running"{t.status=if ["play_media","pause_playback","resume_playback","stop_playback","seek_playback","set_playback_volume"].contains(&t.name.as_str()){"outcome_unknown"}else{"cancelled"}.into();t.error=Some(if ["play_media","pause_playback","resume_playback","stop_playback","seek_playback","set_playback_volume"].contains(&t.name.as_str()){"outcome_unknown"}else{"cancelled"}.into());}}
}
pub fn terminal_after_persist_failure(s:&mut super::model::Snapshot,id:&str,outcome:Result<Value,String>,irreversible:bool){
 if let Some(t)=s.tasks.iter_mut().find(|t|t.id==id){
  if irreversible {t.status="outcome_unknown".into();t.error=Some("outcome_unknown".into());}
  else {t.status="failed".into();t.error=Some("task_persistence_failed".into());}
  if let Ok(v)=outcome {t.result=v;}
 }
 s.busy=false;s.companion.current_state="idle".into();
}

pub async fn run(app:&tauri::AppHandle,name:&str,args:Value,message:&str,approved:bool,expected:Option<Option<String>>)->Result<String,String>{
 capabilities::validate(name,&args)?;
 let mut task=Task::new(name,args.clone(),"",message);
 let binding=expected.unwrap_or_else(||super::player_api::state(app)["sessionId"].as_str().map(str::to_owned));
 task.expected_session_id=binding.clone();
 let waiting=["play_media","stop_playback"].contains(&name)&&!approved;
 mutate(app,|s|{
  task.conversation_id=s.conversations.iter().find(|c|c.messages.iter().any(|m|m.id==message)).map(|c|c.id.clone()).ok_or("request_missing")?;
  if waiting{task.status="awaiting_confirmation".into();}
  s.tasks.push(task.clone());if s.tasks.len()>100{s.tasks.remove(0);}
  s.companion.current_state="working".into();Ok(())
 })?;
 if waiting{return Ok(capabilities::feedback(&json!({"status":"awaiting_confirmation"})))}
 let outcome=tokio::time::timeout(Duration::from_secs(35),execute(app,name,&args,binding.as_deref())).await.unwrap_or_else(|_|Err(if ["play_media","pause_playback","resume_playback","stop_playback","seek_playback","set_playback_volume"].contains(&name){"outcome_unknown"}else{"timeout"}.into()));
 let irreversible=["play_media","pause_playback","resume_playback","stop_playback","seek_playback","set_playback_volume"].contains(&name);
 if mutate(app,|s|{
  if let Some(t)=s.tasks.iter_mut().find(|t|t.id==task.id){
   match &outcome{Ok(v)=>{t.status="completed".into();t.result=v.clone();},Err(e)=>{t.status=if e=="outcome_unknown"{"outcome_unknown"}else{"failed"}.into();t.error=Some(e.clone());}}
  }Ok(())
 }).is_err(){
  if let Ok(mut c)=app.state::<Core>().state.lock(){terminal_after_persist_failure(&mut c.snapshot,&task.id,outcome.clone(),irreversible);}
  return Err(if irreversible{"outcome_unknown".into()}else{"task_persistence_failed".into()});
 }
 outcome.map(|v|capabilities::feedback(&v))
}
async fn execute(app:&tauri::AppHandle,name:&str,args:&Value,session:Option<&str>)->Result<Value,String>{
 match name{
  "get_current_playback"=>LumoraPlayerAdapter(app).get_state(),
  "pause_playback"=>LumoraPlayerAdapter(app).control("pause",session).await,
  "resume_playback"=>LumoraPlayerAdapter(app).control("resume",session).await,
  "stop_playback"=>LumoraPlayerAdapter(app).control("stop",session).await,
  "seek_playback"=>LumoraPlayerAdapter(app).control_args("seek",session,json!({"position_sec":args["positionSec"]})).await,
  "set_playback_volume"=>LumoraPlayerAdapter(app).control_args("setVolume",session,json!({"volume":args["volume"]})).await,
  "search_media"=>integration::domain(app,args.clone()).await,
  "get_media_detail"=>{let r=integration::domain(app,args.clone()).await?;if r["item"].is_null(){Err("not_found".into())}else{Ok(r)}},
  "get_recent_media"=>integration::domain(app,json!({"recent":args["kind"],"limit":args.get("limit").cloned().unwrap_or(json!(8))})).await,
  "get_media_categories"=>Ok(json!({"kinds":["movie","series","documentary","anime","variety","homevideo","other"]})),
  "get_lumora_context"=>Ok(integration::context(app)),
  "navigate_to_media"|"navigate_to_library"|"navigate_home"=>{
   if name=="navigate_to_media"{let r=integration::domain(app,json!({"id":args["id"]})).await?;if r["item"].is_null(){return Err("not_found".into())}}
   navigate(app,if name=="navigate_to_media"{"media"}else if name=="navigate_home"{"home"}else{"library"},args.clone()).await
  },
  "play_media"=>{
   let r=integration::domain(app,args.clone()).await?;if r["item"].is_null(){return Err("not_found".into())}
   LumoraPlayerAdapter(app).play(args["id"].as_str().ok_or("validation_failed")?,session).await
  },
  _=>Err("capability_unknown".into())
 }
}
struct NavGuard{app:tauri::AppHandle,id:String}
impl Drop for NavGuard{fn drop(&mut self){if let Ok(mut i)=self.app.state::<Core>().integration.lock(){i.navigation.remove(&self.id);}}}
async fn navigate(app:&tauri::AppHandle,target:&str,args:Value)->Result<Value,String>{
 if integration::context(app)["application"]["available"]!=true{return Err("unavailable".into())}
 let main=app.get_webview_window("main").ok_or("unavailable")?;
 let id=engine::unique_id("nav");let(tx,rx)=tokio::sync::oneshot::channel();
 app.state::<Core>().integration.lock().map_err(|_|"core_busy")?.navigation.insert(id.clone(),tx);
 let _guard=NavGuard{app:app.clone(),id:id.clone()};
 main.show().map_err(|_|"unavailable")?;let _=main.unminimize();let _=main.set_focus();
 app.emit_to("main","jarvis:navigate",json!({"id":id,"target":target,"args":args,"deadline":integration::millis()+5000})).map_err(|_|"ipc_failed")?;
 match tokio::time::timeout(Duration::from_secs(5),rx).await{Ok(Ok(true))=>Ok(json!({"navigated":true})),Ok(_)=>Err("navigation_failed".into()),Err(_)=>Err("timeout".into())}
}
pub fn start(app:&tauri::AppHandle,name:&str,args:Value,confirmation:Option<&str>)->Result<Value,String>{
 capabilities::validate(name,&args)?;
 let binding=super::player_api::state(app)["sessionId"].as_str().map(str::to_owned);
 let core=app.state::<Core>();
 let (request,reg)={
  let mut c=core.state.lock().map_err(|_|"core_busy")?;
  if c.snapshot.busy{return Err("request_busy".into())}
  let old=c.snapshot.clone();
  if let Some(id)=confirmation{
   let conversation=c.snapshot.active_conversation_id.clone();
   let t=c.snapshot.tasks.iter_mut().find(|t|t.id==id).ok_or("confirmation_replayed")?;
   if !t.confirmable(&conversation,integration::millis())||t.name!=name||t.args!=args{return Err("confirmation_expired".into())}
   if t.expected_session_id!=binding{return Err("confirmation_expired".into())}
   t.status="confirmed".into();
  }
  let conversation=c.snapshot.active_conversation_id.clone();
  let text=if confirmation.is_some(){"确认执行播放操作".into()}else{format!("Lumora · {}",name)};
  let (request,_)=match engine::begin(&mut c.snapshot,&conversation,&text){Ok(v)=>v,Err(e)=>{c.snapshot=old;return Err(e)}};
  let(abort,reg)=AbortHandle::new_pair();
  if let Err(e)=c.changed(app){c.snapshot=old;return Err(e)}
  c.request=Some((request.clone(),abort));(request,reg)
 };
 let out=request.clone();let a=app.clone();let n=name.to_string();let approved=confirmation.is_some();
 tauri::async_runtime::spawn(async move{
  let result=match Abortable::new(run(&a,&n,args,&request,approved,Some(binding)),reg).await{Ok(v)=>v,Err(_)=>Err("cancelled".into())};
  let core=a.state::<Core>();if let Ok(mut c)=core.state.lock(){if c.request.as_ref().is_some_and(|(id,_)|id==&request){c.request.take();engine::finish(&mut c.snapshot,&request,result);if c.changed(&a).is_err(){super::broadcast(&a,&c.snapshot);}}}
 });
 Ok(json!({"requestId":out}))
}

#[cfg(test)]
mod stage3_review_tests {
 use super::*;
 #[test] fn persist_failure_never_leaves_task_running(){
  let mut s=super::super::model::Snapshot::default();let mut t=Task::new("search_media",json!({}),"c","m");t.status="running".into();s.tasks.push(t.clone());
  terminal_after_persist_failure(&mut s,&t.id,Ok(json!({"items":[]})),false);
  assert_ne!(s.tasks[0].status,"running");assert_eq!(s.tasks[0].status,"failed");assert!(!s.busy);
 }
 #[test] fn irreversible_persist_failure_is_outcome_unknown(){
  let mut s=super::super::model::Snapshot::default();let mut t=Task::new("play_media",json!({"id":"movie:1"}),"c","m");t.status="running".into();s.tasks.push(t.clone());
  terminal_after_persist_failure(&mut s,&t.id,Ok(json!({"status":"launch_started"})),true);
  assert_eq!(s.tasks[0].status,"outcome_unknown");assert_eq!(s.tasks[0].error.as_deref(),Some("outcome_unknown"));
 }
}
