use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
fn file(dir: &Path, reference: &str) -> PathBuf {
    let mut h = Sha256::new();
    h.update(reference.as_bytes());
    dir.join(format!("{:x}.dpapi", h.finalize()))
}
#[cfg(windows)]
mod dpapi {
    use std::{ffi::c_void, ptr};
    #[repr(C)]
    struct Blob {
        len: u32,
        data: *mut u8,
    }
    #[link(name = "crypt32")]
    unsafe extern "system" {
        fn CryptProtectData(
            input: *const Blob,
            description: *const u16,
            entropy: *const Blob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            output: *mut Blob,
        ) -> i32;
        fn CryptUnprotectData(
            input: *const Blob,
            description: *mut *mut u16,
            entropy: *const Blob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            output: *mut Blob,
        ) -> i32;
        fn CryptStringToBinaryA(
            input: *const u8,
            len: u32,
            flags: u32,
            output: *mut u8,
            output_len: *mut u32,
            skip: *mut u32,
            used: *mut u32,
        ) -> i32;
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn LocalFree(mem: *mut c_void) -> *mut c_void;
    }
    pub fn crypt(input: &[u8], protect: bool) -> Result<Vec<u8>, String> {
        let data = Blob {
            len: input.len().try_into().map_err(|_| "credential_too_large")?,
            data: input.as_ptr() as *mut u8,
        };
        let mut out = Blob {
            len: 0,
            data: ptr::null_mut(),
        };
        let ok = unsafe {
            if protect {
                CryptProtectData(
                    &data,
                    ptr::null(),
                    ptr::null(),
                    ptr::null_mut(),
                    ptr::null_mut(),
                    1,
                    &mut out,
                )
            } else {
                CryptUnprotectData(
                    &data,
                    ptr::null_mut(),
                    ptr::null(),
                    ptr::null_mut(),
                    ptr::null_mut(),
                    1,
                    &mut out,
                )
            }
        };
        if ok == 0 {
            return Err("credential_dpapi_failed".into());
        }
        let result = unsafe { std::slice::from_raw_parts(out.data, out.len as usize).to_vec() };
        if !protect {
            unsafe {
                ptr::write_bytes(out.data, 0, out.len as usize);
            }
        }
        unsafe {
            LocalFree(out.data as *mut c_void);
        }
        Ok(result)
    }
    pub fn legacy(data: &[u8]) -> Result<Vec<u8>, String> {
        let mut len = 0u32;
        if unsafe {
            CryptStringToBinaryA(
                data.as_ptr(),
                data.len() as u32,
                1,
                ptr::null_mut(),
                &mut len,
                ptr::null_mut(),
                ptr::null_mut(),
            )
        } == 0
        {
            return Err("credential_invalid".into());
        }
        let mut out = vec![0; len as usize];
        if unsafe {
            CryptStringToBinaryA(
                data.as_ptr(),
                data.len() as u32,
                1,
                out.as_mut_ptr(),
                &mut len,
                ptr::null_mut(),
                ptr::null_mut(),
            )
        } == 0
        {
            return Err("credential_invalid".into());
        }
        out.truncate(len as usize);
        Ok(out)
    }
}
#[cfg(not(windows))]
mod dpapi {
    pub fn crypt(_: &[u8], _: bool) -> Result<Vec<u8>, String> {
        Err("credential_windows_required".into())
    }
    pub fn legacy(_: &[u8]) -> Result<Vec<u8>, String> {
        Err("credential_windows_required".into())
    }
}
pub fn has(dir: &Path, reference: &str) -> bool {
    file(dir, reference).is_file()
}
pub fn save(dir: &Path, reference: &str, secret: &str) -> Result<(), String> {
    if secret.is_empty() || secret.len() > 8192 {
        return Err("credential_invalid".into());
    }
    let encrypted = dpapi::crypt(secret.as_bytes(), true)?;
    fs::create_dir_all(dir).map_err(|_| "credential_dir_failed")?;
    let path = file(dir, reference);
    let tmp = path.with_extension("dpapi.tmp");
    let mut output = fs::File::create(&tmp).map_err(|_| "credential_write_failed")?;
    output
        .write_all(b"JDP2")
        .and_then(|_| output.write_all(&encrypted))
        .and_then(|_| output.sync_all())
        .map_err(|_| "credential_write_failed")?;
    drop(output);
    fs::rename(&tmp, &path).map_err(|_| "credential_write_failed".into())
}
pub fn read(dir: &Path, reference: &str) -> Result<String, String> {
    let encrypted = fs::read(file(dir, reference)).map_err(|_| "credential_missing")?;
    if encrypted.len() > 65536 {
        return Err("credential_invalid".into());
    }
    let data = if encrypted.starts_with(b"JDP2") {
        encrypted[4..].to_vec()
    } else {
        dpapi::legacy(&encrypted)?
    };
    String::from_utf8(dpapi::crypt(&data, false)?).map_err(|_| "credential_invalid".into())
}
pub fn clear(dir: &Path, reference: &str) -> Result<(), String> {
    match fs::remove_file(file(dir, reference)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("credential_clear_failed".into()),
    }
}
#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn fixture_roundtrip() {
        let dir = std::env::temp_dir().join(format!("jarvis-creds-{}", std::process::id()));
        super::save(&dir, "fixture", "fixture-secret").unwrap();
        super::save(&dir, "fixture", "fixture-secret-2-你好").unwrap();
        let raw = std::fs::read(super::file(&dir, "fixture")).unwrap();
        assert!(!raw.windows(7).any(|w| w == b"fixture"));
        assert_eq!(
            super::read(&dir, "fixture").unwrap(),
            "fixture-secret-2-你好"
        );
        super::clear(&dir, "fixture").unwrap();
        assert!(!super::has(&dir, "fixture"));
        let _ = std::fs::remove_dir(dir);
    }
}
