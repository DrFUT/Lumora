//! Typed control relay. Rust owns processes; Node owns Core/session/event rules.
use std::collections::HashMap;
use std::io::{BufRead,BufReader,Write};
use std::process::{Child,ChildStdin,Command,Stdio};
use std::sync::{Arc,Mutex,mpsc,atomic::{AtomicBool,Ordering}};
use std::time::{Duration,Instant};
use serde_json::{Value,json};
use tauri::{AppHandle,Manager,Window};

pub struct InteractiveState(pub Mutex<Option<Arc<SessionProcess>>>);
impl Default for InteractiveState {fn default()->Self{Self(Mutex::new(None))}}
pub struct SessionProcess {
    job:super::child_job::ChildJob,
    children:Mutex<Vec<Child>>,helper:Mutex<Option<ChildStdin>>,bridge:Mutex<Option<ChildStdin>>,
    pending:Mutex<HashMap<String,mpsc::Sender<Result<Value,String>>>>,
    terminal:AtomicBool,closing:AtomicBool,bridge_connected:AtomicBool,last_snapshot:Mutex<Option<Value>>,
}
impl Drop for SessionProcess {fn drop(&mut self){self.shutdown();}}
fn write(slot:&Mutex<Option<ChildStdin>>,value:&Value)->Result<(),String>{
    let mut guard=slot.lock().map_err(|_|"pipe_lock_failed")?;
    let pipe=guard.as_mut().ok_or("pipe_closed")?;
    writeln!(pipe,"{value}").and_then(|_|pipe.flush()).map_err(|_|"pipe_write_failed".into())
}
fn env(name:&str)->Result<String,String>{std::env::var(name).map_err(|_|format!("{name}_missing"))}
fn valid_id(value:&str)->bool{value.len()==36&&value.chars().all(|c|c.is_ascii_hexdigit()||c=='-')}
fn reject_reopen(terminal:bool,bridge_connected:bool)->bool{!terminal&&bridge_connected}
fn mark_disconnected(snapshot:&mut Value,code:&str){
    if !["ended","stopped","error"].contains(&snapshot["state"].as_str().unwrap_or("")){
        snapshot["state"]=json!("error");snapshot["error"]=json!({"code":code,"retryable":true});
    }
    snapshot["engine"]=json!({});
}
fn media_uri_from_request(request:&Value)->Result<&str,String>{
    let uri=request["location"]["uri"].as_str().filter(|uri|!uri.trim().is_empty()).ok_or("media_uri_missing")?;
    Ok(uri)
}
impl SessionProcess {
    pub fn shutdown(&self) {
        if self.closing.swap(true,Ordering::SeqCst){return;}
        let _=write(&self.helper,&json!({"action":"shutdown"}));
        self.helper.lock().unwrap().take();
        if let Ok(mut children)=self.children.lock(){
            for mut child in children.drain(..){
                let deadline=Instant::now()+Duration::from_secs(3);
                while child.try_wait().ok().flatten().is_none()&&Instant::now()<deadline{std::thread::sleep(Duration::from_millis(20));}
                let forced=child.try_wait().ok().flatten().is_none();if forced{let _=child.kill();}
                super::setup_log(&format!("interactive child pid={} forced={} wait={:?}",child.id(),forced,child.wait()));
            }
        }
        if let Ok(mut pending)=self.pending.lock(){for (_,sender) in pending.drain(){let _=sender.send(Err("session_closed".into()));}}
    }
}
pub fn open(handle:AppHandle,window:Window,request_id:String)->Result<String,String>{
    if !valid_id(&request_id){return Err("unsupported_request".into());}
    let state=handle.state::<InteractiveState>();
    let mut current=state.0.lock().map_err(|_|"session_lock_failed")?;
    if let Some(previous)=current.as_ref(){
        if reject_reopen(previous.terminal.load(Ordering::SeqCst),previous.bridge_connected.load(Ordering::SeqCst)){return Err("playback_already_opened".into());}
        previous.shutdown();
    }
    // Resolve configuration before spawning any process. RAII also covers
    // partial startup failures; the private job covers forced host termination.
    let helper_path=env("LUMORA_P1_HELPER")?;
    let bridge_path=env("LUMORA_P1_BRIDGE_HOST")?;
    let request_path=env("LUMORA_P1_BRIDGE_REQUEST")?;
    let request_text=std::fs::read_to_string(request_path).map_err(|_|"playback_request_unavailable")?;
    let request:Value=serde_json::from_str(&request_text).map_err(|_|"playback_request_invalid")?;
    let media=media_uri_from_request(&request)?;
    let runtime=Arc::new(SessionProcess{job:super::child_job::ChildJob::new()?,children:Mutex::new(Vec::new()),helper:Mutex::new(None),bridge:Mutex::new(None),pending:Mutex::new(HashMap::new()),terminal:AtomicBool::new(false),closing:AtomicBool::new(false),bridge_connected:AtomicBool::new(true),last_snapshot:Mutex::new(None)});
    let host=window.hwnd().map_err(|_|"host_hwnd_missing")?.0 as u64;
    let video=super::video_surface::hwnd(&window)?;
    let python=std::env::var("LUMORA_P1_PYTHON").unwrap_or_else(|_|"python".into());
    let mut helper_command=Command::new(python);
    if super::integration::enabled(){helper_command.arg("-B");}
    helper_command.arg(helper_path).arg("--parent-hwnd").arg(video.to_string()).arg("--host-hwnd").arg(host.to_string()).arg("--media").arg(media).stdin(Stdio::piped()).stdout(Stdio::piped());
    #[cfg(windows)] if super::integration::enabled(){use std::os::windows::process::CommandExt;helper_command.creation_flags(0x08000000);}
    let mut helper=helper_command.spawn().map_err(|_|"helper_spawn_failed")?;
    if let Err(error)=runtime.job.assign(&helper){let _=helper.kill();let _=helper.wait();return Err(error);}
    super::setup_log(&format!("interactive helper spawned pid={}",helper.id()));
    let helper_out=match helper.stdout.take(){Some(pipe)=>pipe,None=>{let _=helper.kill();let _=helper.wait();return Err("helper_stdout_missing".into());}};
    *runtime.helper.lock().unwrap()=helper.stdin.take();runtime.children.lock().unwrap().push(helper);
    let node=std::env::var("LUMORA_P1_NODE").unwrap_or_else(|_|"node".into());
    let mut bridge_command=Command::new(node);
    bridge_command.arg(bridge_path).env("LUMORA_P1_OPEN_REQUEST_ID",&request_id).stdin(Stdio::piped()).stdout(Stdio::piped());
    #[cfg(windows)] if super::integration::enabled(){use std::os::windows::process::CommandExt;bridge_command.creation_flags(0x08000000);}
    let bridge=bridge_command.spawn();
    let mut bridge=match bridge{Ok(c)=>c,Err(_)=>{runtime.shutdown();return Err("bridge_spawn_failed".into());}};
    if let Err(error)=runtime.job.assign(&bridge){let _=bridge.kill();let _=bridge.wait();return Err(error);}
    super::setup_log(&format!("interactive bridge spawned pid={}",bridge.id()));
    let bridge_out=match bridge.stdout.take(){Some(pipe)=>pipe,None=>{let _=bridge.kill();let _=bridge.wait();return Err("bridge_stdout_missing".into());}};
    *runtime.bridge.lock().unwrap()=bridge.stdin.take();runtime.children.lock().unwrap().push(bridge);
    let reader=runtime.clone();
    std::thread::spawn(move||{
        for line in BufReader::new(bridge_out).lines().map_while(Result::ok){
            if line.len()>65536{continue;}
            let value:Value=match serde_json::from_str(&line){Ok(v)=>v,Err(_)=>continue};
            super::integration::send(&value);
            match value["kind"].as_str(){
                Some("fatal")=>{
                    *reader.last_snapshot.lock().unwrap()=Some(value["result"].clone());
                    reader.terminal.store(true,Ordering::SeqCst);
                    reader.bridge_connected.store(false,Ordering::SeqCst);
                    let cleanup=reader.clone();std::thread::spawn(move||cleanup.shutdown());
                }
                Some("engine_command")=>{
                    if ["open","play","pause","stop","seek","setVolume","selectTrack","queryState","queryTracks","queryCapabilities"].contains(&value["action"].as_str().unwrap_or("")){let _=write(&reader.helper,&value);}
                }
                Some("state")=>{
                    if value["result"].is_object(){*reader.last_snapshot.lock().unwrap()=Some(value["result"].clone());}
                    if ["ended","stopped","error"].contains(&value["state"].as_str().unwrap_or("")){reader.terminal.store(true,Ordering::SeqCst);}
                }
                Some("response")=>{
                    if value["ok"]==true{*reader.last_snapshot.lock().unwrap()=Some(value["result"].clone());}
                    if let Some(id)=value["request_id"].as_str(){
                        if let Some(sender)=reader.pending.lock().unwrap().remove(id){
                            let result=if value["ok"]==true {Ok(value["result"].clone())} else {Err("control_rejected_or_failed".into())};let _=sender.send(result);
                        }
                    }
                }
                _=>{}
            }
        }
        reader.terminal.store(true,Ordering::SeqCst);
        if let Some(snapshot)=reader.last_snapshot.lock().unwrap().as_mut(){
            mark_disconnected(snapshot,"BRIDGE_DISCONNECTED");
            super::integration::send(&json!({"kind":"fatal","result":snapshot}));
        }
        reader.bridge_connected.store(false,Ordering::SeqCst);
        if let Ok(mut pending)=reader.pending.lock(){for (_,sender) in pending.drain(){let _=sender.send(Err("bridge_disconnected".into()));}}
        // A dead bridge cannot control the engine. Do not leave it playing.
        reader.shutdown();
    });
    let reader=runtime.clone();
    std::thread::spawn(move||{
        for line in BufReader::new(helper_out).lines().map_while(Result::ok){
            if line.len()>65536{continue;}
            let value:Value=match serde_json::from_str(&line){Ok(v)=>v,Err(_)=>continue};
            if ["ready","commandResult","playing","paused","progress","ended","stopped","error"].contains(&value["type"].as_str().unwrap_or("")){let _=write(&reader.bridge,&value);}
        }
        reader.bridge_connected.store(false,Ordering::SeqCst);
        reader.terminal.store(true,Ordering::SeqCst);
        if let Some(snapshot)=reader.last_snapshot.lock().unwrap().as_mut(){
            mark_disconnected(snapshot,"ENGINE_DISCONNECTED");
        }
        let _=write(&reader.bridge,&json!({"type":"engineDisconnected"}));reader.bridge.lock().unwrap().take();
        super::setup_log("interactive helper stdout closed; bridge stdin released");
    });
    super::setup_log(&format!("interactive launch host={host} video={video} request_id={request_id}"));
    *current=Some(runtime);Ok(request_id)
}
pub fn control(handle:AppHandle,command:Value)->Result<Value,String>{
    let id=command["request_id"].as_str().filter(|id|valid_id(id)).ok_or("request_id_invalid")?.to_string();
    if command["schemaVersion"]!=1||!["queryState","queryCapabilities","queryTracks","play","pause","stop","seek","setVolume","selectTrack"].contains(&command["action"].as_str().unwrap_or("")){return Err("unsupported_request".into());}
    let state=handle.state::<InteractiveState>();let runtime=state.0.lock().map_err(|_|"session_lock_failed")?.clone().ok_or("session_missing")?;
    if runtime.closing.load(Ordering::SeqCst)||!runtime.bridge_connected.load(Ordering::SeqCst){
        if command["action"]=="queryState"{
            if let Some(mut snapshot)=runtime.last_snapshot.lock().unwrap().clone(){
                if snapshot["session_id"]!=command["session_id"]{return Err("stale_session".into());}
                snapshot["request_id"]=json!(id);return Ok(snapshot);
            }
        }
        return Err("bridge_disconnected".into());
    }
    let (tx,rx)=mpsc::channel();
    {let mut pending=runtime.pending.lock().unwrap();if pending.contains_key(&id){return Err("request_in_flight".into());}pending.insert(id.clone(),tx);}
    if let Err(error)=write(&runtime.bridge,&json!({"kind":"control","command":command})){runtime.pending.lock().unwrap().remove(&id);return Err(error);}
    let response=rx.recv_timeout(Duration::from_secs(8)).map_err(|_|"control_timeout".to_string());
    runtime.pending.lock().unwrap().remove(&id);response?
}
pub fn shutdown(handle:&AppHandle){if let Ok(mut state)=handle.state::<InteractiveState>().0.lock(){if let Some(runtime)=state.take(){runtime.shutdown();}}}
pub fn fail(handle:&AppHandle,code:&str){
    let runtime=handle.state::<InteractiveState>().0.lock().ok().and_then(|state|state.clone());
    if let Some(runtime)=runtime{
        if let Some(snapshot)=runtime.last_snapshot.lock().unwrap().as_mut(){snapshot["state"]=json!("error");snapshot["error"]=json!({"code":code,"retryable":false});super::integration::send(&json!({"kind":"fatal","result":snapshot}));}
        runtime.terminal.store(true,Ordering::SeqCst);runtime.bridge_connected.store(false,Ordering::SeqCst);
        std::thread::spawn(move||runtime.shutdown());
    }
}

#[cfg(test)]
mod tests {
    use super::{media_uri_from_request,reject_reopen,mark_disconnected};
    use serde_json::json;

    #[test]
    fn engine_media_comes_from_the_open_request() {
        let request=json!({"location":{"uri":"file:///selected/non-primary.mp4"}});
        assert_eq!(media_uri_from_request(&request).unwrap(),"file:///selected/non-primary.mp4");
    }

    #[test]
    fn missing_or_empty_open_uri_is_rejected() {
        assert_eq!(media_uri_from_request(&json!({"location":{}})).unwrap_err(),"media_uri_missing");
        assert_eq!(media_uri_from_request(&json!({"location":{"uri":"  "}})).unwrap_err(),"media_uri_missing");
    }

    #[test]
    fn disconnected_or_terminal_session_can_be_explicitly_reopened() {
        assert!(reject_reopen(false, true));
        assert!(!reject_reopen(false, false));
        assert!(!reject_reopen(true, true));
    }

    #[test]
    fn disconnection_clears_tracks_without_relabeling_a_normal_stop() {
        let mut stopped=json!({"state":"stopped","error":null,"engine":{"tracks":[{"id":1,"type":"sub"}]}});
        mark_disconnected(&mut stopped,"ENGINE_DISCONNECTED");
        assert_eq!(stopped["state"],"stopped");
        assert!(stopped["error"].is_null());
        assert_eq!(stopped["engine"],json!({}));
        let mut playing=json!({"state":"playing","engine":{"tracks":[{"id":2}]}});
        mark_disconnected(&mut playing,"ENGINE_DISCONNECTED");
        assert_eq!(playing["state"],"error");
        assert_eq!(playing["error"]["code"],"ENGINE_DISCONNECTED");
        assert_eq!(playing["engine"],json!({}));
        let mut failed=json!({"state":"error","error":{"code":"HISTORY_WRITE_FAILED"},"engine":{"aid":"1"}});
        mark_disconnected(&mut failed,"BRIDGE_DISCONNECTED");
        assert_eq!(failed["error"]["code"],"HISTORY_WRITE_FAILED");
        assert_eq!(failed["engine"],json!({}));
    }
}
