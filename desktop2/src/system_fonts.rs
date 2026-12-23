use serde_json::Value;

#[cfg(target_os = "macos")]
extern "C" {
    fn pitu_copy_system_fonts() -> *mut std::ffi::c_char;
    fn pitu_free_system_fonts(json: *mut std::ffi::c_char);
}

#[tauri::command]
pub async fn system_fonts() -> Result<Value, String> {
    #[cfg(target_os = "macos")]
    return tauri::async_runtime::spawn_blocking(|| unsafe {
        let json = pitu_copy_system_fonts();
        if json.is_null() {
            return Err("无法读取系统字体".into());
        }
        let result = serde_json::from_slice(std::ffi::CStr::from_ptr(json).to_bytes())
            .map_err(|error| error.to_string());
        pitu_free_system_fonts(json);
        result
    })
    .await
    .map_err(|error| error.to_string())?;

    #[cfg(not(target_os = "macos"))]
    Err("当前系统未提供原生字体列表".into())
}
