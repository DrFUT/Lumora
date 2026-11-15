//! Stage B seam: no playback mutation until official-service adaptation in Stage C.
use serde_json::{Value,json};
use tauri::Manager;
pub struct LumoraPlayerAdapter<'a>(pub &'a tauri::AppHandle);
pub fn state(app:&tauri::AppHandle)->Value {let raw=app.state::<std::sync::Arc<crate::lumora_player::PlayerManager>>().status();json!({"available":false,"sessionId":raw["session_id"],"playbackState":"unavailable","reason":"adapter_migration_pending"})}
impl LumoraPlayerAdapter<'_>{
 pub fn get_state(&self)->Result<Value,String>{Ok(state(self.0))}
 pub async fn control(&self,_action:&str,_session:Option<&str>)->Result<Value,String>{Err("playback_api_unavailable".into())}
 pub async fn play(&self,_id:&str,_session:Option<&str>)->Result<Value,String>{Err("playback_api_unavailable".into())}
}
