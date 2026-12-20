use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::Command,
    sync::Mutex,
};
use tauri::ipc::{InvokeBody, Request};

pub struct Files {
    pub default: PathBuf,
    pub settings: PathBuf,
    pub approved: Mutex<Vec<PathBuf>>,
    pub saved: Mutex<Vec<PathBuf>>,
}
impl Files {
    pub fn new(default: PathBuf, settings: PathBuf) -> Self {
        let approved = fs::read(&settings)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        Self {
            default,
            settings,
            approved: Mutex::new(approved),
            saved: Mutex::default(),
        }
    }
    fn resolve(&self, folder: Option<&str>) -> Result<PathBuf, String> {
        if let Some(dir) = folder.filter(|s| !s.is_empty()) {
            let dir = PathBuf::from(dir);
            if self.approved.lock().unwrap().contains(&dir) && dir.is_dir() {
                return Ok(dir);
            }
            return Err("请重新选择保存目录".into());
        }
        Ok(self.default.clone())
    }
}

#[tauri::command]
pub async fn choose(files: tauri::State<'_, Files>) -> Result<Option<PathBuf>, String> {
    let Some(folder) = rfd::AsyncFileDialog::new().pick_folder().await else {
        return Ok(None);
    };
    let dir = folder.path().to_owned();
    let mut paths = files.approved.lock().unwrap();
    if !paths.contains(&dir) {
        paths.push(dir.clone());
        let bytes = serde_json::to_vec(&*paths).map_err(|e| e.to_string())?;
        fs::write(&files.settings, bytes).map_err(|e| e.to_string())?;
    }
    Ok(Some(dir))
}
fn reveal(p: &Path) {
    #[cfg(windows)]
    {
        let folder=if p.is_dir(){p}else{p.parent().unwrap_or(p)};
        let _=Command::new("explorer.exe").arg(folder).spawn();
    }
    #[cfg(not(windows))]
    {
    let mut cmd = Command::new("/usr/bin/open");
    if !p.is_dir() {
        cmd.arg("-R");
    }
    let _ = cmd.arg(p).spawn();
    }
}
#[tauri::command]
pub fn open_export(
    files: tauri::State<Files>,
    folder: Option<String>,
    id: Option<usize>,
) -> Result<(), String> {
    let path = match id {
        Some(i) => files
            .saved
            .lock()
            .unwrap()
            .get(i)
            .cloned()
            .ok_or("文件已失效")?,
        None => files.resolve(folder.as_deref())?,
    };
    reveal(&path);
    Ok(())
}
fn allowed(name: &str) -> bool {
    !name.starts_with('.')
        && !name.contains(['/', '\\', ':', '\0'])
        && matches!(
            name.rsplit('.')
                .next()
                .unwrap_or_default()
                .to_lowercase()
                .as_str(),
            "png" | "jpg" | "jpeg" | "pdf" | "psd" | "webp" | "gif"
        )
}
fn write_unique(dir: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    if !allowed(name) || bytes.is_empty() {
        return Err("无效的导出文件".into());
    }
    let (stem, ext) = name.rsplit_once('.').ok_or("缺少扩展名")?;
    for n in 0..10000 {
        let path = dir.join(if n == 0 {
            name.into()
        } else {
            format!("{stem} ({n}).{ext}")
        });
        match fs::File::create_new(&path) {
            Ok(mut f) => {
                if let Err(e) = f.write_all(bytes).and_then(|_| f.sync_all()) {
                    let _ = fs::remove_file(&path);
                    return Err(e.to_string());
                }
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("同名文件过多".into())
}
#[tauri::command]
pub async fn write_image(
    files: tauri::State<'_, Files>,
    request: Request<'_>,
) -> Result<Value, String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("缺少图像".into());
    };
    let length = u32::from_le_bytes(data.get(..4).ok_or("缺少参数")?.try_into().unwrap()) as usize;
    let raw = data.get(4..4 + length).ok_or("无效参数")?;
    let args: Value = serde_json::from_slice(raw).map_err(|e| e.to_string())?;
    let dir = files.resolve(args["folder"].as_str())?;
    let name = args["name"].as_str().ok_or("缺少文件名")?;
    let path = write_unique(&dir, name, &data[4 + length..])?;
    if args["show"] == true {
        reveal(&path)
    }
    let mut saved = files.saved.lock().unwrap();
    let result = json!({"name":path.file_name().unwrap().to_string_lossy(),"id":saved.len()});
    saved.push(path);
    Ok(result)
}
#[tauri::command]
pub fn project_list(files: tauri::State<Files>, dir: String) -> Result<Vec<String>, String> {
    let dir = files.resolve(Some(&dir))?;
    let mut names: Vec<_> = fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|f| f.is_file()))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| allowed(n) && !n.to_lowercase().ends_with(".pdf"))
        .collect();
    names.sort();
    Ok(names)
}
#[tauri::command]
pub fn project_read(
    files: tauri::State<Files>,
    dir: String,
    name: String,
) -> Result<tauri::ipc::Response, String> {
    let path = files.resolve(Some(&dir))?.join(&name);
    if !allowed(&name) || path.is_symlink() {
        return Err("无法读取此文件".into());
    }
    Ok(tauri::ipc::Response::new(
        fs::read(path).map_err(|e| e.to_string())?,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn file_names_and_collisions() {
        for bad in [
            "../test.png",
            "/tmp/foo.jpg",
            ".png",
            "x.app",
            "a/b.psd",
            "foo.png/other.png",
        ] {
            assert!(!allowed(bad));
        }
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join(format!("export-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let first = write_unique(&dir, "原图.png", b"original").unwrap();
        let second = write_unique(&dir, "原图.png", b"next").unwrap();
        assert_eq!(second.file_name().unwrap(), "原图 (1).png");
        assert_eq!(fs::read(&first).unwrap(), b"original");
        assert_eq!(fs::read(&second).unwrap(), b"next");
        fs::remove_file(first).unwrap();
        fs::remove_file(second).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
