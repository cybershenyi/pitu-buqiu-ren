use serde_json::Value;

#[cfg(target_os = "macos")]
extern "C" {
    fn pitu_copy_system_fonts() -> *mut std::ffi::c_char;
    fn pitu_free_system_fonts(json: *mut std::ffi::c_char);
    fn pitu_copy_installed_font(
        names: *const std::ffi::c_char,
        preferred_file: *const std::ffi::c_char,
        length: *mut usize,
    ) -> *mut u8;
    fn pitu_free_font_data(data: *mut u8);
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

#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn system_font_bytes(
    names: Vec<String>,
    preferred_file: Option<String>,
) -> Result<tauri::ipc::Response, String> {
    if names.is_empty() || names.len() > 6
        || names.iter().any(|name| name.is_empty() || name.len() > 180 || name.contains('\0'))
    {
        return Err("字体名称无效".into());
    }
    let preferred = preferred_file
        .map(|file| {
            if file.len() > 160 || file.is_empty() || file.contains(['/', '\\']) {
                return Err("字体文件名无效".to_string());
            }
            std::ffi::CString::new(file).map_err(|error| error.to_string())
        })
        .transpose()?;
    let lookup = std::ffi::CString::new(serde_json::to_vec(&names).map_err(|error| error.to_string())?)
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || unsafe {
        let mut length = 0;
        let data = pitu_copy_installed_font(
            lookup.as_ptr(),
            preferred.as_ref().map_or(std::ptr::null(), |name| name.as_ptr()),
            &mut length,
        );
        if data.is_null() {
            return Err("找不到唯一匹配的本机字体文件".into());
        }
        let bytes = std::slice::from_raw_parts(data, length).to_vec();
        pitu_free_font_data(data);
        Ok(tauri::ipc::Response::new(bytes))
    })
    .await
    .map_err(|error| error.to_string())?
}
