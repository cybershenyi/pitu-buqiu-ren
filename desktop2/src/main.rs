#![cfg_attr(target_os="windows", windows_subsystem="windows")]
mod files;
use files::*;
use pitu_recognition::{Index, Match};
use serde_json::{json, Value};
use std::{env, fs, time::Instant};
use tauri::ipc::{InvokeBody, Request};
use tauri::Manager;

struct Lab {
    index: Index,
    info: Value,
    profiles: Value,
    smoke: bool,
}

fn load(resources: &std::path::Path) -> Result<Lab, String> {
    let read = |name: &str| -> Result<Value, String> {
        let path = if name == "PITU_LIBRARY" && resources.join("training.json").exists() {
            resources.join("training.json")
        } else {
            env::var_os(name)
                .ok_or_else(|| format!("missing {name}"))?
                .into()
        };
        serde_json::from_slice(&fs::read(path).map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())
    };
    let mut lib = read("PITU_LIBRARY")?;
    if lib["format"] != "glyphdesk-training-v1" {
        return Err("unsupported library".into());
    }
    let profiles = lib["profiles"].take();
    let mut index = Index::default();
    let entries = profiles.as_object().ok_or("invalid profiles")?;
    for (id, p) in entries {
        index.register(id.clone(), p["pixelKey"].as_str().map(String::from));
    }
    if resources.join("pixels.json").exists() {
        let data = fs::read(resources.join("pixels.json")).map_err(|e|e.to_string())?;
        index.load_pixels(serde_json::from_slice(&data).map_err(|e|e.to_string())?);
    }
    let mut refs = 0;
    let mut skipped = 0;
    if resources.join("grid.bin").exists() {
        refs =
            index.load_grid(&fs::read(resources.join("grid.bin")).map_err(|e| e.to_string())?)?;
    } else if env::var_os("PITU_MANIFEST").is_some() {
        let m = read("PITU_MANIFEST")?;
        for (id, path) in m["paths"].as_object().ok_or("invalid manifest")? {
            let mut valid = || -> Option<()> {
                if !entries.contains_key(id) {
                    return None;
                }
                let path = std::path::Path::new(path.as_str()?);
                let meta = path.metadata().ok()?;
                if !meta.is_file() || meta.len() > 32 * 1024 * 1024 {
                    return None;
                }
                let data = fs::read(path).ok()?;
                if pitu_recognition::hash(&data) != *id {
                    return None;
                }
                index.add_reference(&data).ok()
            };
            if valid().is_some() {
                refs += 1
            } else {
                skipped += 1
            }
        }
    }
    let smoke = env::var_os("PITU_LAB_TEST").is_some();
    let info = json!({"count":entries.len(),"refs":refs,"skipped":skipped,"smoke":smoke});
    Ok(Lab {
        index,
        info,
        profiles,
        smoke,
    })
}

#[tauri::command]
fn summary(lab: tauri::State<Lab>) -> Value {
    lab.info.clone()
}

fn check(lab: &Lab, data: &[u8]) -> Result<Value, String> {
    if data.len() > 32 * 1024 * 1024 {
        return Err("图片超过 32 MiB".into());
    }
    let t = Instant::now();
    let (status, key) = match lab
        .index
        .lookup(data)
        .map_err(|_| "无法解码，请选择有效的 PNG 或 JPEG 图片")?
    {
        Match::Exact(k) => ("exact", Some(k)),
        Match::Review(k) => ("review", Some(k)),
        Match::Ambiguous => ("ambiguous", None),
        Match::Unknown => ("unknown", None),
    };
    let mut out = json!({"hash":pitu_recognition::hash(data),"id":key,"status":status,"ms":t.elapsed().as_secs_f64()*1000.0});
    if let Some(k) = key {
        let p = &lab.profiles[k];
        out["profile"] = json!({"app":p["app"],"system":p["system"],"device":p["device"],"explicit":p["explicitFonts"]==true,"fields":p["fields"].as_array().map(Vec::len)});
    }
    Ok(out)
}
#[tauri::command]
async fn inspect(request: Request<'_>, lab: tauri::State<'_, Lab>) -> Result<Value, String> {
    match request.body() {
        InvokeBody::Raw(data) => check(&lab, data),
        _ => Err("图片数据无效".into()),
    }
}
#[tauri::command]
fn smoke_done(app: tauri::AppHandle, lab: tauri::State<Lab>, ok: bool) {
    if lab.smoke {
        println!("WEBVIEW SMOKE {ok} {}", lab.info);
        app.exit(if ok { 0 } else { 1 });
    }
}
#[tauri::command]
fn qa(app: tauri::AppHandle, msg: String) {
    if env::var_os("PITU_QA").is_some() {
        #[cfg(target_os = "windows")]
        {
            use std::io::Write;
            let dir = std::path::PathBuf::from(env::var_os("PITU_QA").unwrap());
            let _ = std::fs::create_dir_all(&dir);
            if let Ok(mut log) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("result.log")) {
                let _ = writeln!(log, "editor: {}", msg);
            }
        }
        #[cfg(not(target_os = "windows"))]
        println!("editor: {}", msg);
        if msg == "PASS" {
            app.exit(0)
        } else if msg.starts_with("FAIL") {
            app.exit(1)
        }
    }
}
#[tauri::command]
fn built_in(lab: tauri::State<Lab>) -> Value {
    lab.profiles.clone()
}
fn local_url(scheme:&str,host:Option<&str>)->bool {
    (scheme=="tauri" && host==Some("localhost")) ||
    (cfg!(windows) && matches!(scheme,"http"|"https") && host==Some("tauri.localhost"))
}
fn main() {
    let res = env::current_exe()
        .unwrap()
        .parent()
        .unwrap()
        .join("../Resources");
    let editor = res.join("editor.html").is_file();
    let lab = load(&res).unwrap_or_else(|e| {
        eprintln!("training index {e}");
        std::process::exit(2)
    });
    let builder = tauri::Builder::default()
        .manage(lab)
        .invoke_handler(tauri::generate_handler![
            summary,
            inspect,
            smoke_done,
            built_in,
            qa,
            choose,
            open_export,
            write_image,
            project_list,
            project_read
        ]);
    builder
 .setup(move |app|{
 let qa=env::var_os("PITU_QA").is_some();
 let default=if qa {env::var_os("PITU_QA").unwrap().into()}else{app.path().download_dir()?};
 let settings=if qa {default.clone()}else{app.path().app_data_dir()?};
 fs::create_dir_all(&settings)?;
 app.manage(Files::new(default,settings.join("folders.json")));
 let mut win=tauri::WebviewWindowBuilder::new(app,"main",tauri::WebviewUrl::App("index.html".into()))
 .disable_drag_drop_handler().incognito(qa).inner_size(1380.,860.).min_inner_size(980.,640.).center()
 .title(if editor{"P图不求人 · 2.0.0"}else{"识别实验室"});
 if editor{
 win=win.on_navigation(|url|local_url(url.scheme(),url.host_str()))
 .initialization_script(format!("window.__PITU_QA__={qa}"))
 .on_web_resource_request(move|req,resp|{
 if !local_url(req.uri().scheme_str().unwrap_or(""),req.uri().host()){return}
 let path=req.uri().path();
 let (file,mime)=if matches!(path,"/"|"/index.html"){
 (res.join("editor.html"),"text/html; charset=utf-8")
 }else if let Some(n)=path.strip_prefix("/android-fonts/"){
 if n.contains(['/', '%'])||!n.ends_with(".ttf")&&!n.ends_with(".otf"){return}
 (res.join("android-fonts").join(n),"application/octet-stream")
 }else{return};
 if let Ok(bytes)=fs::read(file){
 *resp.status_mut()=tauri::http::StatusCode::OK;
 let headers=resp.headers_mut();
 headers.clear();
 headers.insert("content-type",mime.parse().unwrap());
 headers.insert("content-security-policy","default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data: ipc: http://ipc.localhost; object-src 'none'; frame-src 'none'".parse().unwrap());
 *resp.body_mut()=std::borrow::Cow::Owned(bytes);
 }
 });
 }
 win.build()?;
 Ok(())
 }).run(tauri::generate_context!()).expect("desktop runtime");
}
