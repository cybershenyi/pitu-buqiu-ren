use crate::files::Files;
use std::ffi::{c_char, c_void, CString};

use std::sync::Mutex;
use tauri::ipc::Channel;

// AppKit allows one mouse drag at a time. End notifications include Escape
// and drops outside the webview, where no DOM mouseup is delivered.
static END: Mutex<Option<Channel<()>>> = Mutex::new(None);

#[no_mangle]
pub extern "C" fn pitu_drag_ended() {
    let channel = END.lock().ok().and_then(|mut slot| slot.take());
    if let Some(channel) = channel {
        let _ = channel.send(());
    }
}

extern "C" {
    fn pitu_drag(window: *mut c_void, files: *const *const c_char, count: usize) -> bool;
}

// Synchronous Tauri commands run on the UI thread. Only accept session export IDs.
#[tauri::command]
pub fn drag_exports(
    window: tauri::WebviewWindow,
    files: tauri::State<Files>,
    ids: Vec<usize>,
    ended: Channel<()>,
) -> Result<(), String> {
    let saved = files.saved.lock().map_err(|_| "无法读取导出记录")?;
    if ids.is_empty() || ids.len() > saved.len() {
        return Err("没有可拖出的成片".into());
    }
    let mut paths = Vec::with_capacity(ids.len());
    for id in ids {
        let path = saved.get(id).ok_or("导出记录已失效")?;
        if !path.symlink_metadata().is_ok_and(|m| m.is_file()) {
            return Err("成片已移动或删除，请重新导出".into());
        }
        paths.push(CString::new(path.as_os_str().as_encoded_bytes()).map_err(|_| "路径无效")?);
    }
    drop(saved);
    let ptrs: Vec<_> = paths.iter().map(|s| s.as_ptr()).collect();
    let native = window.ns_window().map_err(|e| e.to_string())?;
    *END.lock().map_err(|_| "拖拽状态不可用")? = Some(ended);
    // AppKit copies file paths into NSURLs before returning.
    if unsafe { pitu_drag(native, ptrs.as_ptr(), ptrs.len()) } {
        Ok(())
    } else {
        pitu_drag_ended();
        Err("请按住成片并拖动".into())
    }
}
