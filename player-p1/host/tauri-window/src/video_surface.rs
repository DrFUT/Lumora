//! One native video child and a disjoint WebView control strip. No overlays.
use std::ffi::c_void;
use std::sync::{Mutex,atomic::{AtomicIsize, Ordering}};
use tauri::{Manager, PhysicalPosition, PhysicalSize, Rect, Window};

pub struct VideoSurface(pub AtomicIsize,pub Mutex<Option<String>>);
impl Default for VideoSurface { fn default() -> Self { Self(AtomicIsize::new(0),Mutex::new(None)) } }

#[link(name="user32")]
unsafe extern "system" {
    fn CreateWindowExW(ex:u32,class:*const u16,title:*const u16,style:u32,x:i32,y:i32,w:i32,h:i32,parent:*mut c_void,menu:*mut c_void,instance:*mut c_void,param:*mut c_void)->*mut c_void;
    fn SetWindowPos(hwnd:*mut c_void,after:*mut c_void,x:i32,y:i32,w:i32,h:i32,flags:u32)->i32;
    fn GetWindowLongPtrW(hwnd:*mut c_void,index:i32)->isize;
    fn SetWindowLongPtrW(hwnd:*mut c_void,index:i32,value:isize)->isize;
    fn IsWindow(hwnd:*mut c_void)->i32;
    fn GetParent(hwnd:*mut c_void)->*mut c_void;
}
pub fn create(window:&Window)->Result<(),String> {
    let parent=window.hwnd().map_err(|_|"host_hwnd_missing")?.0 as *mut c_void;
    let class:Vec<u16>="STATIC\0".encode_utf16().collect();
    let title:Vec<u16>="LumoraP1VideoSurface\0".encode_utf16().collect();
    let child=unsafe {
        let style=GetWindowLongPtrW(parent,-16);
        SetWindowLongPtrW(parent,-16,style | 0x02000000 | 0x04000000);
        CreateWindowExW(0,class.as_ptr(),title.as_ptr(),0x56000004,0,0,1280,480,parent,std::ptr::null_mut(),std::ptr::null_mut(),std::ptr::null_mut())
    };
    if child.is_null() { return Err("video_surface_create_failed".into()); }
    window.state::<VideoSurface>().0.store(child as isize,Ordering::SeqCst);
    Ok(())
}
pub fn hwnd(window:&Window)->Result<u64,String> {
    if window.state::<VideoSurface>().1.lock().map_err(|_|"surface_lock_failed")?.is_some(){return Err("video_surface_failed".into());}
    let handle=window.state::<VideoSurface>().0.load(Ordering::SeqCst);
    if handle==0 || unsafe { IsWindow(handle as *mut c_void) }==0 {return Err("video_surface_unavailable".into());}
    if unsafe {GetParent(handle as *mut c_void)} != window.hwnd().map_err(|_|"host_hwnd_missing")?.0 as *mut c_void {return Err("video_surface_parent_mismatch".into());}
    Ok(handle as u64)
}
pub fn failed(window:&Window,error:String){*window.state::<VideoSurface>().1.lock().unwrap()=Some(error);}
pub fn destroyed(window:&Window){window.state::<VideoSurface>().0.store(0,Ordering::SeqCst);}
pub fn layout(window:&Window)->Result<(),String> {
    let size=window.inner_size().map_err(|_|"window_size_unavailable")?;
    if size.width==0 || size.height==0 {return Ok(());}
    let scale=window.scale_factor().unwrap_or(1.0);
    let controls=((190.0*scale).round() as u32).min(size.height.saturating_sub(80));
    let video_height=size.height-controls;
    let child=hwnd(window)?;
    if unsafe {SetWindowPos(child as *mut c_void,std::ptr::null_mut(),0,0,size.width as i32,video_height as i32,0x0014)}==0 {return Err("video_surface_layout_failed".into());}
    if let Some(webview)=window.app_handle().get_webview("controls") {
        webview.set_bounds(Rect{position:PhysicalPosition::new(0,video_height as i32).into(),size:PhysicalSize::new(size.width,controls).into()}).map_err(|_|"control_strip_layout_failed")?;
    }
    super::setup_log(&format!("layout host={} video={} width={} video_height={} controls_height={}",window.hwnd().map(|h|h.0 as u64).unwrap_or(0),child,size.width,video_height,controls));
    Ok(())
}
