// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(windows)]
mod single_instance {
    use std::ffi::c_void;

    const ERROR_ALREADY_EXISTS: u32 = 183;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn CreateMutexW(
            attributes: *mut c_void,
            initial_owner: i32,
            name: *const u16,
        ) -> *mut c_void;
        fn GetLastError() -> u32;
        fn SetLastError(error: u32);
        fn ReleaseMutex(handle: *mut c_void) -> i32;
        fn CloseHandle(handle: *mut c_void) -> i32;
    }

    pub struct Guard(*mut c_void);

    pub enum Start {
        First(Guard),
        AlreadyRunning,
        Unavailable,
    }

    pub fn acquire(identifier: &str) -> Start {
        let name: Vec<u16> = format!("Local\\{identifier}.single-instance")
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        unsafe {
            SetLastError(0);
        }
        let handle = unsafe { CreateMutexW(std::ptr::null_mut(), 1, name.as_ptr()) };
        if handle.is_null() {
            return Start::Unavailable;
        }

        if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
            unsafe {
                CloseHandle(handle);
            }
            Start::AlreadyRunning
        } else {
            Start::First(Guard(handle))
        }
    }

    impl Drop for Guard {
        fn drop(&mut self) {
            unsafe {
                ReleaseMutex(self.0);
                CloseHandle(self.0);
            }
        }
    }
}

#[cfg(not(windows))]
mod single_instance {
    pub struct Guard;

    pub enum Start {
        First(Guard),
        AlreadyRunning,
        Unavailable,
    }

    pub fn acquire(_identifier: &str) -> Start {
        Start::First(Guard)
    }
}

fn main() {
    // Installed builds put the stable launcher at the install root and the
    // Tauri application under versions/<version>. Development and legacy
    // single-directory installs have no versions directory and continue into
    // the normal Tauri entry point below.
    if app_lib::launcher::maybe_run() {
        return;
    }
    let _running_guard = match app_lib::launcher::running_guard() { Ok(g) => g, Err(_) => return };
    let context = tauri::generate_context!();
    // Isolated package fault injection: never compiled into release builds.
    #[cfg(debug_assertions)]
    if std::env::var("LUMORA_TEST_FAULT").as_deref() == Ok("entry-crash")
        && std::env::var("LUMORA_TEST_FAULT_VERSION").ok().as_deref()
            == context.config().version.as_deref()
    {
        std::process::exit(44);
    }
    // Separate configured applications must not share the production instance lock.
    let _instance_guard = match single_instance::acquire(&context.config().identifier) {
        single_instance::Start::First(guard) => Some(guard),
        single_instance::Start::AlreadyRunning => return,
        single_instance::Start::Unavailable => None,
    };

    app_lib::run_with_context(context);
}
