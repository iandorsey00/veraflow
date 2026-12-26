use crate::{CHROME_ORIGIN, HOST_NAME};
use serde_json::json;
use std::{
    ffi::{OsStr, OsString},
    fs, io,
    os::windows::ffi::{OsStrExt, OsStringExt},
    path::{Path, PathBuf},
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS},
    System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegDeleteKeyExW, RegGetValueW, RegOpenKeyExW, RegSetValueExW,
        HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, KEY_WOW64_32KEY, KEY_WOW64_64KEY,
        REG_OPTION_NON_VOLATILE, REG_SZ, RRF_RT_REG_SZ,
    },
};

const VIEWS: [u32; 2] = [KEY_WOW64_32KEY, KEY_WOW64_64KEY];

fn wide(value: impl AsRef<OsStr>) -> Vec<u16> {
    value.as_ref().encode_wide().chain([0]).collect()
}

fn key_path() -> Vec<u16> {
    wide(format!(
        r"SOFTWARE\Google\Chrome\NativeMessagingHosts\{HOST_NAME}"
    ))
}

struct Key(HKEY);
impl Drop for Key {
    fn drop(&mut self) {
        unsafe {
            RegCloseKey(self.0);
        }
    }
}

fn status(result: u32) -> io::Result<()> {
    if result == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(io::Error::from_raw_os_error(result as i32))
    }
}

fn query(view: u32) -> io::Result<Option<PathBuf>> {
    let mut key = null_mut();
    let result = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            key_path().as_ptr(),
            0,
            KEY_QUERY_VALUE | view,
            &mut key,
        )
    };
    if result == ERROR_FILE_NOT_FOUND {
        return Ok(None);
    }
    status(result)?;
    let key = Key(key);
    let mut path = [0u16; 32768];
    let mut size = (path.len() * 2) as u32;
    status(unsafe {
        RegGetValueW(
            key.0,
            null(),
            null(),
            RRF_RT_REG_SZ,
            null_mut(),
            path.as_mut_ptr().cast(),
            &mut size,
        )
    })?;
    let limit = size as usize / 2;
    if limit == 0 || limit > path.len() || path[limit - 1] != 0 || path[..limit - 1].contains(&0) {
        return Err(io::Error::other("manifest_path"));
    }
    Ok(Some(PathBuf::from(OsString::from_wide(&path[..limit - 1]))))
}

fn register_view(view: u32, manifest: &Path) -> io::Result<()> {
    let mut key = null_mut();
    status(unsafe {
        RegCreateKeyExW(
            HKEY_CURRENT_USER,
            key_path().as_ptr(),
            0,
            null(),
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE | view,
            null(),
            &mut key,
            null_mut(),
        )
    })?;
    let key = Key(key);
    let path = wide(manifest);
    status(unsafe {
        RegSetValueExW(
            key.0,
            null(),
            0,
            REG_SZ,
            path.as_ptr().cast(),
            (path.len() * 2) as u32,
        )
    })
}

fn remove_view(view: u32, manifest: &Path) -> io::Result<()> {
    if query(view)?.as_deref() != Some(manifest) {
        return Ok(());
    }
    let result = unsafe { RegDeleteKeyExW(HKEY_CURRENT_USER, key_path().as_ptr(), view, 0) };
    if result == ERROR_FILE_NOT_FOUND {
        Ok(())
    } else {
        status(result)
    }
}

pub fn configure(register: bool) -> io::Result<()> {
    let binary = std::env::current_exe()?;
    if binary.file_name() != Some(OsStr::new("veraflow-ticket-host.exe")) {
        return Err(io::Error::other("development_helper_path"));
    }
    let manifest = binary.with_file_name(format!("{HOST_NAME}.json"));
    if !register {
        for view in VIEWS {
            remove_view(view, &manifest)?;
        }
        return match fs::remove_file(&manifest) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error),
        };
    }

    let previous = [query(VIEWS[0])?, query(VIEWS[1])?];
    if previous.iter().flatten().any(|path| path != &manifest) {
        return Err(io::Error::other("other_development_host"));
    }
    let was_registered = previous.iter().any(Option::is_some);
    let contents = serde_json::to_vec_pretty(&json!({
        "name": HOST_NAME,
        "description": "VeraFlow fictional ticket development connection",
        "path": binary.to_str().ok_or_else(|| io::Error::other("development_helper_path"))?,
        "type": "stdio",
        "allowed_origins": [CHROME_ORIGIN.trim()],
    }))?;
    crate::transport::write_private(&manifest, &contents)?;
    for (index, view) in VIEWS.into_iter().enumerate() {
        if let Err(error) = register_view(view, &manifest) {
            for rollback in 0..=index {
                if previous[rollback].is_none() {
                    let _ = remove_view(VIEWS[rollback], &manifest);
                }
            }
            if !was_registered {
                let _ = fs::remove_file(&manifest);
            }
            return Err(error);
        }
    }
    Ok(())
}
