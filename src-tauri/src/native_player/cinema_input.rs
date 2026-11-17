//! RECONSTRUCTED_FOR_CINEMA_UI_BASELINE: event-driven wake and hidden-window keys.
//! The hooks never inspect other applications' text and only intercept this owner's shortcuts.
use serde_json::json;
use std::sync::{
    Mutex, OnceLock,
    atomic::{AtomicBool, AtomicIsize, AtomicU32, AtomicU64, Ordering},
    mpsc,
};
use tauri::{AppHandle, Emitter};
#[repr(C)]
#[derive(Clone, Copy)]
struct Point {
    x: i32,
    y: i32,
}
#[repr(C)]
struct Rect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}
#[repr(C)]
struct Msg {
    hwnd: isize,
    message: u32,
    wparam: usize,
    lparam: isize,
    time: u32,
    point: Point,
    private: u32,
}
#[repr(C)]
struct Mouse {
    point: Point,
    data: u32,
    flags: u32,
    time: u32,
    extra: usize,
}
#[repr(C)]
struct Key {
    vk: u32,
    scan: u32,
    flags: u32,
    time: u32,
    extra: usize,
}
type HookProc = unsafe extern "system" fn(i32, usize, isize) -> isize;
#[link(name = "user32")]
unsafe extern "system" {
    fn SetWindowsHookExW(kind: i32, callback: HookProc, module: isize, thread: u32) -> isize;
    fn UnhookWindowsHookEx(hook: isize) -> i32;
    fn CallNextHookEx(hook: isize, code: i32, w: usize, l: isize) -> isize;
    fn PeekMessageW(msg: *mut Msg, window: isize, min: u32, max: u32, remove: u32) -> i32;
    fn TranslateMessage(msg: *const Msg) -> i32;
    fn DispatchMessageW(msg: *const Msg) -> isize;
    fn Sleep(milliseconds: u32);
    fn PostThreadMessageW(thread: u32, msg: u32, w: usize, l: isize) -> i32;
    fn GetForegroundWindow() -> isize;
    fn GetAncestor(window: isize, flag: u32) -> isize;
    fn GetClientRect(window: isize, rect: *mut Rect) -> i32;
    fn ClientToScreen(window: isize, point: *mut Point) -> i32;
    fn GetAsyncKeyState(vk: i32) -> i16;
    fn SetWinEventHook(
        min: u32,
        max: u32,
        module: isize,
        callback: unsafe extern "system" fn(isize, u32, isize, i32, i32, u32, u32),
        process: u32,
        thread: u32,
        flags: u32,
    ) -> isize;
    fn UnhookWinEvent(hook: isize) -> i32;
}
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetCurrentThreadId() -> u32;
    fn GetModuleHandleW(name: *const u16) -> isize;
    fn GetTickCount64() -> u64;
}
struct Context {
    app: AppHandle,
    host: AtomicIsize,
    overlay: AtomicIsize,
    visible: AtomicBool,
    wake_pending: AtomicBool,
    wake_deadline: AtomicU64,
    focused: AtomicBool,
    captured: AtomicU64,
    thread: AtomicU32,
    stopping: AtomicBool,
}
static CONTEXT: OnceLock<Context> = OnceLock::new();
static THREAD: Mutex<Option<std::thread::JoinHandle<()>>> = Mutex::new(None);
static STARTS: AtomicU64 = AtomicU64::new(0);
static STOPS: AtomicU64 = AtomicU64::new(0);
static KEY_CALLS: AtomicU64 = AtomicU64::new(0);
static MOUSE_CALLS: AtomicU64 = AtomicU64::new(0);
static FOCUS_CALLS: AtomicU64 = AtomicU64::new(0);
static EMITS: AtomicU64 = AtomicU64::new(0);
static EMIT_FAILURES: AtomicU64 = AtomicU64::new(0);
static EMIT_MAX_US: AtomicU64 = AtomicU64::new(0);
static PUMPS: AtomicU64 = AtomicU64::new(0);
static POLLED_KEYS: AtomicU64 = AtomicU64::new(0);
static KEY_HOOK: AtomicIsize = AtomicIsize::new(0);
static MOUSE_HOOK: AtomicIsize = AtomicIsize::new(0);
static FOCUS_HOOK: AtomicIsize = AtomicIsize::new(0);
pub fn debug() -> serde_json::Value {
    let c = CONTEXT.get();
    let foreground = unsafe { GetForegroundWindow() };
    if let Some(c) = c { let thread = c.thread.load(Ordering::SeqCst); if thread != 0 { unsafe { PostThreadMessageW(thread, 0x8001, 0, 0); } } }
    json!({"starts":STARTS.load(Ordering::SeqCst),"stops":STOPS.load(Ordering::SeqCst),"key_callbacks":KEY_CALLS.load(Ordering::SeqCst),"mouse_callbacks":MOUSE_CALLS.load(Ordering::SeqCst),"focus_callbacks":FOCUS_CALLS.load(Ordering::SeqCst),"emits":EMITS.load(Ordering::SeqCst),"emit_failures":EMIT_FAILURES.load(Ordering::SeqCst),"emit_max_us":EMIT_MAX_US.load(Ordering::SeqCst),"pump_messages":PUMPS.load(Ordering::SeqCst),"key_hook":KEY_HOOK.load(Ordering::SeqCst),"mouse_hook":MOUSE_HOOK.load(Ordering::SeqCst),"focus_hook":FOCUS_HOOK.load(Ordering::SeqCst),"foreground":foreground,"context":c.map(|c|json!({"thread":c.thread.load(Ordering::SeqCst),"host":c.host.load(Ordering::SeqCst),"overlay":c.overlay.load(Ordering::SeqCst),"visible":c.visible.load(Ordering::SeqCst),"focused":c.focused.load(Ordering::SeqCst),"stopping":c.stopping.load(Ordering::SeqCst),"captured":c.captured.load(Ordering::SeqCst),"owned_foreground":own(c,foreground)}))})
}
fn own(c: &Context, h: isize) -> bool {
    let root = unsafe { GetAncestor(h, 2) };
    (h != 0 && (h == c.host.load(Ordering::Relaxed) || h == c.overlay.load(Ordering::Relaxed)))
        || (root != 0
            && (root == c.host.load(Ordering::Relaxed) || root == c.overlay.load(Ordering::Relaxed)))
}
fn needs_native_keys(visible: bool, foreground: isize, host: isize, overlay: isize) -> bool {
    // A visible overlay may not own keyboard focus after restoring the native
    // host. Only the focused WebView can receive DOM keys; keep host shortcuts
    // on the native route without capturing visible WebView input twice.
    foreground != 0 && (foreground == host || (!visible && foreground == overlay))
}
fn native_key_route(c: &Context) -> bool {
    let root = unsafe { GetAncestor(GetForegroundWindow(), 2) };
    needs_native_keys(c.visible.load(Ordering::Relaxed), root,
        c.host.load(Ordering::Relaxed), c.overlay.load(Ordering::Relaxed))
}
fn emit(c: &Context, value: serde_json::Value) {
    EMITS.fetch_add(1, Ordering::Relaxed);
    let began = std::time::Instant::now();
    if c.app.emit_to("controls", "cinema-native", value).is_err() { EMIT_FAILURES.fetch_add(1, Ordering::Relaxed); }
    EMIT_MAX_US.fetch_max(began.elapsed().as_micros() as u64, Ordering::Relaxed);
}
unsafe extern "system" fn foreground(
    _: isize,
    _: u32,
    hwnd: isize,
    _: i32,
    _: i32,
    _: u32,
    _: u32,
) {
    FOCUS_CALLS.fetch_add(1, Ordering::Relaxed);
    if let Some(c) = CONTEXT.get() {
        let focused = own(c, hwnd);
        if c.focused.swap(focused, Ordering::SeqCst) != focused {
            emit(c, json!({"kind":"focus","focused":focused}));
        }
    }
}
unsafe extern "system" fn mouse(code: i32, w: usize, l: isize) -> isize {
    MOUSE_CALLS.fetch_add(1, Ordering::Relaxed);
    if code >= 0 && w == 0x0200 {
        if let Some(c) = CONTEXT.get() {
            if !c.visible.load(Ordering::Relaxed) && own(c, unsafe { GetForegroundWindow() }) {
                let point = unsafe { (*(l as *const Mouse)).point };
                let host = c.host.load(Ordering::Relaxed);
                let mut rect = Rect {
                    left: 0,
                    top: 0,
                    right: 0,
                    bottom: 0,
                };
                let mut origin = Point { x: 0, y: 0 };
                unsafe {
                    GetClientRect(host, &mut rect);
                    ClientToScreen(host, &mut origin);
                }
                if point.x >= origin.x
                    && point.y >= origin.y
                    && point.x < origin.x + rect.right
                    && point.y < origin.y + rect.bottom
                    && {
                        // A successful native emit can still be missed while
                        // WebView2 is transitioning its transparent hit-test
                        // state.  Retry at a bounded rate until the frontend
                        // acknowledges the wake by making the overlay visible.
                        let now = unsafe { GetTickCount64() };
                        let deadline = c.wake_deadline.load(Ordering::Relaxed);
                        if now >= deadline {
                            c.wake_pending.store(true, Ordering::SeqCst);
                            c.wake_deadline.store(now.saturating_add(250), Ordering::SeqCst);
                            true
                        } else {
                            false
                        }
                    }
                {
                    emit(c, json!({"kind":"activity"}));
                }
            }
        }
    }
    if code >= 0 && w == 0x020A {
        if let Some(c) = CONTEXT.get() {
            if !c.visible.load(Ordering::Relaxed) && own(c, unsafe { GetForegroundWindow() }) {
                let data = unsafe { (*(l as *const Mouse)).data };
                let delta = ((data >> 16) as i16) as i32;
                if delta != 0 {
                    emit(c, json!({"kind":"wheel","delta":delta}));
                    return 1;
                }
            }
        }
    }
    unsafe { CallNextHookEx(0, code, w, l) }
}
fn dispatch_key(c: &Context, vk: u32, down: bool, repeat: bool) {
    let Some((name, bit)) = key(vk) else { return; };
    let owned = own(c, unsafe { GetForegroundWindow() });
    let modified = unsafe { GetAsyncKeyState(0x11) < 0 || GetAsyncKeyState(0x12) < 0 || GetAsyncKeyState(0x5b) < 0 || GetAsyncKeyState(0x5c) < 0 };
    let captured = c.captured.load(Ordering::Relaxed) & bit != 0;
    if !(captured || (owned && native_key_route(c) && !modified)) { return; }
    if down {
        let already = c.captured.fetch_or(bit, Ordering::SeqCst) & bit != 0;
        if !already || repeat { emit(c, json!({"kind":"key","key":name,"down":true,"repeat":repeat || already})); }
    }
    else if captured { c.captured.fetch_and(!bit, Ordering::SeqCst); emit(c, json!({"kind":"key","key":name,"down":false})); }
}
fn key(vk: u32) -> Option<(&'static str, u64)> {
    match vk {
        0x20 => Some((" ", 1)),
        0x25 => Some(("ArrowLeft", 2)),
        0x27 => Some(("ArrowRight", 4)),
        0x26 => Some(("ArrowUp", 8)),
        0x28 => Some(("ArrowDown", 16)),
        0x46 => Some(("f", 32)),
        0x4d => Some(("m", 64)),
        0x1b => Some(("Escape", 128)),
        0x09 => Some(("Tab", 256)),
        _ => None,
    }
}
fn key_edges(previous: u64, current: u64) -> Vec<(u32, bool)> {
    const KEYS: &[(u32,u64)] = &[(0x20,1),(0x25,2),(0x27,4),(0x26,8),(0x28,16),(0x46,32),(0x4d,64),(0x1b,128),(0x09,256)];
    KEYS.iter().filter_map(|(vk,bit)| { let was=previous&bit!=0; let now=current&bit!=0; (was!=now).then_some((*vk,now)) }).collect()
}
fn poll_keys(c: &Context, previous: &mut u64) {
    const KEYS: &[(i32,u64)] = &[(0x20,1),(0x25,2),(0x27,4),(0x26,8),(0x28,16),(0x46,32),(0x4d,64),(0x1b,128),(0x09,256)];
    let mut current=0; for (vk,bit) in KEYS { if unsafe { GetAsyncKeyState(*vk) } < 0 { current|=*bit; } }
    for (vk,down) in key_edges(*previous,current) { POLLED_KEYS.fetch_add(1,Ordering::Relaxed); dispatch_key(c,vk,down,false); }
    *previous=current;
}
unsafe extern "system" fn keyboard(code: i32, w: usize, l: isize) -> isize {
    KEY_CALLS.fetch_add(1, Ordering::Relaxed);
    if code >= 0 {
        if let Some(c) = CONTEXT.get() {
            let k = unsafe { &*(l as *const Key) };
            if let Some((name, bit)) = key(k.vk) {
                let down = w == 0x0100 || w == 0x0104;
                let up = w == 0x0101 || w == 0x0105;
                let captured = c.captured.load(Ordering::Relaxed) & bit != 0;
                let owned = own(c, unsafe { GetForegroundWindow() });
                let modified = unsafe {
                    GetAsyncKeyState(0x11) < 0
                        || GetAsyncKeyState(0x12) < 0
                        || GetAsyncKeyState(0x5b) < 0
                        || GetAsyncKeyState(0x5c) < 0
                };
                if captured || owned && native_key_route(c) && !modified {
                    if down {
                        let repeat = c.captured.fetch_or(bit, Ordering::SeqCst) & bit != 0;
                        emit(
                            c,
                            json!({"kind":"key","key":name,"down":true,"repeat":repeat}),
                        );
                    }
                    if up {
                        c.captured.fetch_and(!bit, Ordering::SeqCst);
                        emit(c, json!({"kind":"key","key":name,"down":false}));
                    }
                    if owned {
                        return 1;
                    }
                }
            }
        }
    }
    unsafe { CallNextHookEx(0, code, w, l) }
}
pub fn visible(value: bool) {
    if let Some(c) = CONTEXT.get() {
        c.visible.store(value, Ordering::SeqCst);
        c.wake_pending.store(false, Ordering::SeqCst);
        c.wake_deadline.store(0, Ordering::SeqCst);
    }
}
pub fn start(app: AppHandle, host: isize, overlay: isize) -> Result<(), String> {
    STARTS.fetch_add(1, Ordering::Relaxed);
    if host == 0 || overlay == 0 {
        return Err("input_window_missing".into());
    }
    let mut worker = THREAD.lock().map_err(|_| "input_thread_lock")?;
    let c = CONTEXT.get_or_init(|| Context {
        app,
        host: AtomicIsize::new(host),
        overlay: AtomicIsize::new(overlay),
        visible: AtomicBool::new(true),
        wake_pending: AtomicBool::new(false),
        wake_deadline: AtomicU64::new(0),
        focused: AtomicBool::new(true),
        captured: AtomicU64::new(0),
        thread: AtomicU32::new(0),
        stopping: AtomicBool::new(false),
    });
    c.host.store(host, Ordering::SeqCst);
    c.overlay.store(overlay, Ordering::SeqCst);
    visible(true);
    if worker.as_ref().is_some_and(|thread| !thread.is_finished()) {
        return Ok(());
    }
    if let Some(previous) = worker.take() {
        let _ = previous.join();
    }
    c.stopping.store(false, Ordering::SeqCst);
    c.captured.store(0, Ordering::SeqCst);
    let (tx, rx) = mpsc::channel();
    let thread = std::thread::spawn(move || {
        let c = CONTEXT.get().unwrap();
        let mut msg = Msg {
            hwnd: 0,
            message: 0,
            wparam: 0,
            lparam: 0,
            time: 0,
            point: Point { x: 0, y: 0 },
            private: 0,
        };
        unsafe {
            PeekMessageW(&mut msg, 0, 0, 0, 0);
        } // Create the queue before publishing its thread ID.
        c.thread
            .store(unsafe { GetCurrentThreadId() }, Ordering::SeqCst);
        let module = unsafe { GetModuleHandleW(std::ptr::null()) };
        let mouse_hook = unsafe { SetWindowsHookExW(14, mouse, module, 0) };
        let key_hook = unsafe { SetWindowsHookExW(13, keyboard, module, 0) };
        let focus_hook = unsafe { SetWinEventHook(3, 3, 0, foreground, 0, 0, 0) };
        KEY_HOOK.store(key_hook, Ordering::SeqCst);
        MOUSE_HOOK.store(mouse_hook, Ordering::SeqCst);
        FOCUS_HOOK.store(focus_hook, Ordering::SeqCst);
        let ok = mouse_hook != 0 && key_hook != 0 && focus_hook != 0;
        let _ = tx.send(ok);
        if ok && !c.stopping.load(Ordering::SeqCst) {
            // Keep the owner-thread message pump responsive while sampling
            // the small set of player shortcuts.  The low-level hook remains
            // the fast path, but on some WebView2/Windows combinations it is
            // installed successfully and never receives keyboard callbacks.
            // A bounded 8ms edge poll keeps hidden-player shortcuts working
            // without a high-frequency DOM or process-wide polling loop.
            let mut previous_keys = 0u64;
            while !c.stopping.load(Ordering::SeqCst) {
                let mut had_message = false;
                while unsafe { PeekMessageW(&mut msg, 0, 0, 0, 1) } != 0 {
                    had_message = true;
                    if msg.message == 0x0012 {
                        c.stopping.store(true, Ordering::SeqCst);
                        break;
                    }
                    PUMPS.fetch_add(1, Ordering::Relaxed);
                    unsafe {
                        TranslateMessage(&msg);
                        DispatchMessageW(&msg);
                    }
                }
                if c.stopping.load(Ordering::SeqCst) {
                    break;
                }
                poll_keys(c, &mut previous_keys);
                if !had_message {
                    // Keep the edge window shorter than the synthetic and
                    // hardware key press interval used by Windows input.
                    // This is scoped to nine player shortcuts and does not
                    // poll mouse position or update the DOM.
                    unsafe { Sleep(1); }
                }
            }
        }
        unsafe {
            if mouse_hook != 0 {
                UnhookWindowsHookEx(mouse_hook);
            }
            if key_hook != 0 {
                UnhookWindowsHookEx(key_hook);
            }
            if focus_hook != 0 {
                UnhookWinEvent(focus_hook);
            }
        }
        c.thread.store(0, Ordering::SeqCst);
        KEY_HOOK.store(0, Ordering::SeqCst);
        MOUSE_HOOK.store(0, Ordering::SeqCst);
        FOCUS_HOOK.store(0, Ordering::SeqCst);
    });
    *worker = Some(thread);
    let ok = rx
        .recv_timeout(std::time::Duration::from_secs(3))
        .unwrap_or(false);
    drop(worker);
    if ok {
        Ok(())
    } else {
        stop();
        Err("native_input_hook_failed".into())
    }
}
pub fn stop() {
    STOPS.fetch_add(1, Ordering::Relaxed);
    if let Ok(mut worker) = THREAD.lock() {
        if let Some(c) = CONTEXT.get() {
            c.stopping.store(true, Ordering::SeqCst);
            c.captured.store(0, Ordering::SeqCst);
            c.host.store(0, Ordering::SeqCst);
            c.overlay.store(0, Ordering::SeqCst);
            let id = c.thread.load(Ordering::SeqCst);
            if id != 0 {
                unsafe {
                    PostThreadMessageW(id, 0x0012, 0, 0);
                }
            }
        }
        if let Some(thread) = worker.take() {
            let _ = thread.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{key_edges, needs_native_keys};

    #[test]
    fn visible_controls_with_native_host_focus_still_route_shortcuts() {
        assert!(needs_native_keys(true, 11, 11, 12));
        assert!(!needs_native_keys(true, 12, 11, 12));
        assert!(needs_native_keys(false, 11, 11, 12));
        assert!(needs_native_keys(false, 12, 11, 12));
        assert!(!needs_native_keys(false, 99, 11, 12));
        assert!(!needs_native_keys(true, 0, 11, 12));
    }

    #[test]
    fn polling_emits_only_keyboard_edges() {
        assert_eq!(key_edges(0, 1), vec![(0x20, true)]);
        assert_eq!(key_edges(1, 1), Vec::<(u32, bool)>::new());
        assert_eq!(key_edges(1, 0), vec![(0x20, false)]);
        assert_eq!(key_edges(2 | 8, 2 | 16), vec![(0x26, false), (0x28, true)]);
    }
}
