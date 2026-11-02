#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[path = "../launcher.rs"]
#[allow(dead_code)]
mod launcher;
fn main() {
    if let Err(e) = launcher::entry() {
        eprintln!("Lumora recovery: {e}");
        #[cfg(windows)]
        if std::env::var_os("LUMORA_TEST_NO_DIALOG").is_none()
            && !matches!(std::env::args().nth(1).as_deref(),
                Some("--lumora-prepare-payload" | "--lumora-publish-payload" | "--lumora-migrate"))
        {
            #[link(name = "user32")]
            unsafe extern "system" {
                fn MessageBoxW(
                    w: *mut std::ffi::c_void,
                    t: *const u16,
                    c: *const u16,
                    f: u32,
                ) -> i32;
            }
            let text:Vec<u16>=format!("Lumora could not start safely.\n{e}\nYour library and settings are preserved. See launcher.log; repair using the trusted installer.").encode_utf16().chain(Some(0)).collect();
            let title: Vec<u16> = "Lumora recovery".encode_utf16().chain(Some(0)).collect();
            unsafe {
                MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), 0x10);
            }
        }
        std::process::exit(2);
    }
}
