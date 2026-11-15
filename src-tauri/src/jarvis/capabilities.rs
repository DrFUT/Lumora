use serde::{Serialize,Deserialize};
use serde_json::{json,Value};
pub const NAMES:[&str;15]=["get_current_playback","search_media","get_media_detail","get_recent_media","get_media_categories","play_media","pause_playback","resume_playback","stop_playback","seek_playback","set_playback_volume","navigate_to_media","navigate_to_library","navigate_home","get_lumora_context"];
const KINDS:[&str;7]=["movie","series","documentary","anime","variety","homevideo","other"];
pub fn descriptors()->Value {
 let list=NAMES.iter().map(|name|{
  let mut properties=json!({});let mut required=vec![];
  let id=json!({"type":"string","maxLength":40,"format":"lumora-work-id"});
  let kind=json!({"type":"string","enum":KINDS});
  match *name{
   "search_media"=>{properties=json!({"query":{"type":"string","maxLength":200},"kind":kind,"genre":{"type":"string","maxLength":80},"limit":{"type":"integer","minimum":1,"maximum":20}});}
   "get_media_detail"|"play_media"|"navigate_to_media"=>{properties=json!({"id":id});required.push("id");}
   "get_recent_media"=>{properties=json!({"kind":{"type":"string","enum":["added","played"]},"limit":{"type":"integer","minimum":1,"maximum":20}});required.push("kind");}
   "seek_playback"=>{properties=json!({"positionSec":{"type":"number","minimum":0,"maximum":86400}});required.push("positionSec");}
   "set_playback_volume"=>{properties=json!({"volume":{"type":"number","minimum":0,"maximum":100}});required.push("volume");}
   "navigate_to_library"=>{properties=json!({"kind":kind});}
   _=>{}
  }
  json!({"name":name,"parameters":{"type":"object","properties":properties,"required":required,"additionalProperties":false},"confirmation":if ["play_media","stop_playback"].contains(name){"always"}else{"none"},"available":true})
 }).collect::<Vec<_>>();
 json!(list)
}
pub fn validate(name:&str,args:&Value)->Result<(),String>{
 let d=descriptors().as_array().unwrap().iter().find(|d|d["name"]==name).cloned().ok_or("capability_unknown")?;
 let obj=args.as_object().ok_or("validation_failed")?;
 let props=d["parameters"]["properties"].as_object().unwrap();
 if obj.keys().any(|k|!props.contains_key(k))||d["parameters"]["required"].as_array().unwrap().iter().any(|k|!obj.contains_key(k.as_str().unwrap())){return Err("validation_failed".into())}
 for (k,v) in obj{
  let p=&props[k];
  match p["type"].as_str().unwrap(){
   "string"=>{let s=v.as_str().ok_or("validation_failed")?;if s.chars().count()>p["maxLength"].as_u64().unwrap_or(256) as usize{return Err("validation_failed".into())}
    if let Some(values)=p["enum"].as_array(){if !values.contains(v){return Err("validation_failed".into())}}
    if p["format"]=="lumora-work-id"&&!valid_id(s){return Err("validation_failed".into())}
   },
   "integer"=>{let n=v.as_u64().ok_or("validation_failed")?;if n<p["minimum"].as_u64().unwrap()||n>p["maximum"].as_u64().unwrap(){return Err("validation_failed".into())}},
   "number"=>{let n=v.as_f64().filter(|n|n.is_finite()).ok_or("validation_failed")?;if n<p["minimum"].as_f64().unwrap()||n>p["maximum"].as_f64().unwrap(){return Err("validation_failed".into())}},
   _=>return Err("validation_failed".into())
  }
 }
 Ok(())
}
pub fn valid_id(s:&str)->bool{
 let Some((kind,id))=s.split_once(':')else{return false};
 KINDS.contains(&kind)&&!id.starts_with('0')&&id.len()<=15&&!id.is_empty()&&id.bytes().all(|c|c.is_ascii_digit())
}
#[derive(Clone,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Intent{pub capability:String,pub args:Value}
pub fn intent(text:&str)->Result<Option<Intent>,String>{
 let t=text.trim();if !t.starts_with('{'){return Ok(None)}
 let i:Intent=serde_json::from_str(t).map_err(|_|"intent_invalid")?;
 validate(&i.capability,&i.args)?;Ok(Some(i))
}
#[derive(Clone,Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
pub struct Task{
 pub id:String,pub conversation_id:String,pub message_id:String,pub name:String,pub args:Value,
 #[serde(default)] pub expected_session_id:Option<String>,
 pub status:String,pub timestamp:u64,pub result:Value,pub error:Option<String>,
}
impl Task{
 pub fn new(name:&str,args:Value,conversation:&str,message:&str)->Self{
  Self{id:super::engine::unique_id("task"),conversation_id:conversation.into(),message_id:message.into(),name:name.into(),args,expected_session_id:None,status:"running".into(),timestamp:super::integration::millis(),result:Value::Null,error:None}
 }
 pub fn confirmable(&self,conversation:&str,now:u64)->bool{self.status=="awaiting_confirmation"&&self.conversation_id==conversation&&now.saturating_sub(self.timestamp)<60_000}
 pub fn recover(&mut self){if ["running","awaiting_confirmation"].contains(&self.status.as_str()){self.status="interrupted".into();self.error=Some("interrupted".into());}}
}
pub fn task_context(tasks:&[Task],conversation:&str)->Vec<Value>{
 let mut out=Vec::new();
 for t in tasks.iter().filter(|t|t.conversation_id==conversation && t.status=="completed"){
  let mut items=Vec::new();
  if let Some(xs)=t.result["items"].as_array(){for w in xs.iter().take(20){
   if let (Some(id),Some(title))=(w["id"].as_str(),w["title"].as_str()){
    items.push(json!({"id":id,"title":title,"kind":w["kind"],"year":w["year"]}));
   }
  }}
  if let Some(w)=t.result.get("item").filter(|v|v.is_object()){
   if let (Some(id),Some(title))=(w["id"].as_str(),w["title"].as_str()){
    items.push(json!({"id":id,"title":title,"kind":w["kind"],"year":w["year"]}));
   }
  }
  if !items.is_empty(){out.push(json!({"taskId":t.id,"capability":t.name,"items":items}));}
 }
 out
}

pub fn feedback(result:&Value)->String{
 if result["status"]=="awaiting_confirmation"{return "此操作可能打断当前播放，请确认后继续；60 秒内有效。".into()}
 if result["status"]=="launch_started"{return "已通过 Lumora 正式接口启动播放；当前接口无法确认实时播放状态。".into()}
 if let Some(state)=result["playbackState"].as_str(){
  let title=result["media"]["title"].as_str().unwrap_or("当前媒体");let position=result["position"].as_f64().map(|p|format!("，进度 {} 分 {} 秒",p as u64/60,p as u64%60)).unwrap_or_default();
  return format!("{}：{}{}。",title,match state{"playing"=>"正在播放","paused"=>"已暂停","stopped"=>"已停止","ended"=>"已结束","loading"=>"加载中","idle"=>"当前没有播放","error"=>"播放失败",_=>"状态不可用"},position)
 }
 if let Some(items)=result["items"].as_array(){
  if items.is_empty(){return "在你的媒体库中没有找到匹配内容。".into()}
  return format!("从你的媒体库找到 {} 项：{}。可以打开下方媒体详情。",items.len(),items.iter().filter_map(|w|w["title"].as_str()).collect::<Vec<_>>().join("、"))
 }
 if result.get("item").is_some(){return result["item"]["overview"].as_str().filter(|s|!s.is_empty()).map(|s|format!("{}：{}",result["item"]["title"].as_str().unwrap_or("媒体"),s)).unwrap_or_else(||"已读取媒体详情。".into())}
 if result["navigated"]==true{return "已在 Lumora 中打开对应页面。".into()}
 if result.get("kinds").is_some(){return "可查询电影、剧集、纪录片、动漫、综艺、家庭视频及其他媒体。".into()}
 "已读取 Lumora 当前上下文。".into()
}
#[cfg(test)]
mod tests {
 use super::*;use serde_json::json;
 #[test] fn unknown_and_extra_fields_are_denied(){assert!(validate("shell",&json!({})).is_err());assert!(validate("pause_playback",&json!({"command":"x"})).is_err());assert!(validate("search_media",&json!({"sql":"x"})).is_err());}
 #[test] fn schema_bounds_and_types(){for a in [json!({"limit":0}),json!({"limit":21}),json!({"limit":1.5}),json!({"query":3}),json!({"kind":"fake"})]{assert!(validate("search_media",&a).is_err());}assert!(validate("search_media",&json!({"kind":"movie","genre":"科幻","limit":3})).is_ok());}
 #[test] fn ids_cannot_be_paths_or_commands(){for id in ["movie:0","movie:-1","movie:1;cmd","../a","movie:9999999999999999999999","tv:1"]{assert!(validate("play_media",&json!({"id":id})).is_err());}assert!(validate("play_media",&json!({"id":"movie:12"})).is_ok());}
 #[test] fn intent_is_strict_not_executable_text(){assert!(intent("hello").unwrap().is_none());assert!(intent("{\"capability\":\"pause_playback\",\"args\":{}}").unwrap().is_some());assert!(intent("{\"capability\":\"pause_playback\",\"args\":{},\"shell\":\"x\"}").is_err());assert!(intent("{\"capability\":\"shell\",\"args\":{}}").is_err());}
 #[test] fn confirmation_expires_and_cannot_replay(){let mut t=Task::new("play_media",json!({"id":"movie:1"}),"c","m");t.status="awaiting_confirmation".into();t.timestamp=100;assert!(t.confirmable("c",101));assert!(!t.confirmable("other",101));assert!(!t.confirmable("c",60101));t.status="confirmed".into();assert!(!t.confirmable("c",101));}
 #[test] fn task_restore_does_not_resume_effects(){let mut t=Task::new("play_media",json!({"id":"movie:1"}),"c","m");t.status="awaiting_confirmation".into();t.recover();assert_eq!(t.status,"interrupted");}
 #[test] fn descriptors_have_closed_object_schemas(){for d in descriptors().as_array().unwrap(){assert_eq!(d["parameters"]["type"],"object");assert_eq!(d["parameters"]["additionalProperties"],false);}}
}

#[cfg(test)]
mod stage3_review_tests {
 use super::*;
 #[test] fn task_context_preserves_real_ids_for_followup_intent(){
  let mut t=Task::new("search_media",json!({}),"c","m");t.status="completed".into();t.result=json!({"items":[{"id":"movie:12","title":"星际远征","kind":"movie","year":2024,"fileAvailability":"catalogued"}]});
  let v=task_context(&[t],"c");assert_eq!(v[0]["items"][0]["id"],"movie:12");assert_eq!(v[0]["items"][0]["title"],"星际远征");
 }
 #[test] fn task_context_is_scoped_and_redacted(){
  let mut t=Task::new("search_media",json!({}),"other","m");t.status="completed".into();t.result=json!({"items":[{"id":"movie:12","title":"x","path":"secret"}]});
  assert!(task_context(&[t],"c").is_empty());
 }
}

#[cfg(test)] mod native_controls_tests {use super::*;
 #[test] fn native_numeric_control_schema(){
  for (name,key,max) in [("seek_playback","positionSec",86400.0),("set_playback_volume","volume",100.0)] {
   assert!(validate(name,&json!({key:12.5})).is_ok());
   for args in [json!({}),json!({key:-1}),json!({key:"12"}),json!({key:max+1.0}),json!({key:1,"shell":"x"})] {assert!(validate(name,&args).is_err());}
  }
 }
}
