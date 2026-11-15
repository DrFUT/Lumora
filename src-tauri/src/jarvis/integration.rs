use serde_json::{json,Value};
use std::collections::HashMap;
use tauri::Manager;
pub const LEASE_MS:u64=45_000;
#[derive(Default)]
pub struct ContextLease{pub state:Value,pub updated_at:u64}
impl ContextLease{
 pub fn view(&self,now:u64)->Value{
  let fresh=self.updated_at>0&&now.saturating_sub(self.updated_at)<=LEASE_MS;
  let app=if fresh{let mut v=self.state.clone();v["available"]=json!(true);v}else{json!({"available":false,"reason":"context_unavailable"})};
  json!({"application":app,"playback":{"available":false,"reason":"playback_api_unavailable","playbackState":"unknown"},"mediaLibrary":{"available":null,"reason":"query_required"},"timestamp":self.updated_at,"expiresAt":self.updated_at.saturating_add(LEASE_MS)})
 }
}
pub fn millis()->u64{std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64}
pub fn validate_context(v:&Value)->Result<(),String>{
 let o=v.as_object().ok_or("validation_failed")?;
 if o.len()!=4||o.keys().any(|k|!["currentMode","currentPage","channel","currentSelection"].contains(&k.as_str()))||v["currentMode"]!="desktop"{return Err("validation_failed".into())}
 if !["home","channel","library","detail","settings","personal","profile","messages"].contains(&v["currentPage"].as_str().unwrap_or("")){return Err("validation_failed".into())}
 for key in ["channel","currentSelection"] {if !v[key].is_null()&&(!v[key].is_string()||v[key].as_str().unwrap().len()>100){return Err("validation_failed".into())}}
 Ok(())
}
#[derive(Default)]
pub struct Integration{
 pub context:ContextLease,
 pub navigation:HashMap<String,tokio::sync::oneshot::Sender<bool>>,
}
pub fn context(app:&tauri::AppHandle)->Value{
 let mut context=app.state::<super::Core>().integration.lock().map(|s|s.context.view(millis())).unwrap_or_else(|_|json!({"application":{"available":false},"playback":{"available":false}}));
 context["playback"]=super::player_api::state(app);context
}
pub async fn domain(app:&tauri::AppHandle,args:Value)->Result<Value,String>{
 let paths=crate::owned_paths(&app.state::<crate::BridgePaths>());
 // The domain owns DB access. Dropping this future kills its one-shot process.
 let f=crate::dispatch_media_query(paths,args);
 match tokio::time::timeout(std::time::Duration::from_secs(10),f).await{
  Ok(v)=>v,Err(_)=>Err("timeout".into())
 }
}
#[cfg(test)]
mod tests {
 use super::*;
 use serde_json::json;
 #[test] fn stale_context_is_unavailable() {
  let c=ContextLease{state:json!({"currentMode":"desktop","currentPage":"library","channel":"movie","currentSelection":null}),updated_at:100};
  assert_eq!(c.view(45101)["application"]["available"],false);
  assert_eq!(c.view(101)["application"]["currentPage"],"library");
  assert_eq!(c.view(101)["playback"]["available"],false);
 }
 #[test] fn context_rejects_fake_tv_and_unknown_fields(){
  assert!(validate_context(&json!({"currentMode":"tv","currentPage":"home","channel":null,"currentSelection":null})).is_err());
  assert!(validate_context(&json!({"currentMode":"desktop","currentPage":"home","channel":null,"currentSelection":null,"sql":"oops"})).is_err());
 }
 #[test] fn initial_context_does_not_claim_lumora_is_available(){
  assert_eq!(ContextLease::default().view(1)["application"]["available"],false);
 }
}
