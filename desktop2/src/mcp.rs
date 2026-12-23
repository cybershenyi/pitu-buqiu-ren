use serde_json::{json, Value};
use std::{
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    os::unix::{
        fs::{DirBuilderExt, FileTypeExt, MetadataExt},
        net::{UnixListener, UnixStream},
    },
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::Manager;
type Result<T> = std::result::Result<T, String>;
const VERSION: &str = "2025-06-18";
const LIMIT: u64 = 4 * 1024 * 1024;
const WAIT: Duration = Duration::from_secs(90);
static ENABLED: AtomicBool = AtomicBool::new(false);
static PENDING: Mutex<Option<(u64, mpsc::Sender<Value>)>> = Mutex::new(None);
pub fn training_only() -> bool {
    std::env::var_os("PITU_TRAINING_SESSION_DIR").is_some()
}
fn endpoint() -> Result<PathBuf> {
    let dir = if let Some(session) = std::env::var_os("PITU_TRAINING_SESSION_DIR") {
        let dir=PathBuf::from(session);
        if !dir.is_absolute() || !dir.exists() {
            return Err("后台训练会话须使用已创建的绝对目录".into());
        }
        dir
    } else if let Some(qa) = std::env::var_os("PITU_QA") {
        PathBuf::from(qa).join("mcp")
    } else {
        PathBuf::from(std::env::var_os("HOME").ok_or("HOME")?).join(".pitu-mcp")
    };
    if !dir.exists() {
        fs::DirBuilder::new()
            .mode(0o700)
            .create(&dir)
            .map_err(err)?;
    }
    let meta = dir.symlink_metadata().map_err(err)?;
    if !meta.is_dir()
        || meta.mode() & 0o077 != 0
        || meta.uid() != dir.parent().unwrap().metadata().map_err(err)?.uid()
    {
        return Err("MCP 目录权限异常".into());
    }
    Ok(dir.join("editor.sock"))
}
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn line(r: &mut impl BufRead) -> Result<String> {
    let mut s = String::new();
    r.take(LIMIT).read_line(&mut s).map_err(err)?;
    if !s.ends_with('\n') {
        return Err("连接关闭或消息超出限制".into());
    }
    Ok(s)
}
pub fn restore_enabled(settings: &Path) -> bool {
    let enabled = fs::read(settings.join("mcp-enabled.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<bool>(&bytes).ok())
        .unwrap_or(false);
    ENABLED.store(enabled, Ordering::Release);
    enabled
}

#[tauri::command]
pub fn mcp_enabled(on: bool, files: tauri::State<'_, crate::files::Files>) -> Result<()> {
    if training_only() {
        return Err("后台训练会话不能修改 MCP 开关".into());
    }
    let file = files.settings.with_file_name("mcp-enabled.json");
    let pending = file.with_extension(format!("{}.tmp", std::process::id()));
    // Disable access immediately, even if persisting the new setting fails.
    if !on {
        ENABLED.store(false, Ordering::Release);
    }
    fs::write(&pending, if on { "true" } else { "false" }).map_err(err)?;
    fs::rename(&pending, file).map_err(err)?;
    ENABLED.store(on, Ordering::Release);
    Ok(())
}
#[tauri::command]
pub fn mcp_reply(id: u64, value: Value) {
    let mut p = PENDING.lock().unwrap();
    if p.as_ref().map(|x| x.0) == Some(id) {
        let _ = p.take().unwrap().1.send(value);
    }
}
fn schemas() -> &'static Value {
    static LIST: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
    LIST.get_or_init(|| serde_json::from_str(include_str!("tools.json")).unwrap())
}
fn matches_schema(s: &Value, v: &Value) -> bool {
    match s["type"].as_str().unwrap_or("") {
        "object" => v.as_object().is_some_and(|obj| {
            let props = s["properties"].as_object().unwrap();
            props.len() == obj.len()
                && props
                    .iter()
                    .all(|(k, p)| obj.get(k).is_some_and(|x| matches_schema(p, x)))
        }),
        "array" => v.as_array().is_some_and(|a| {
            !a.is_empty()
                && a.len() <= s["maxItems"].as_u64().unwrap() as usize
                && a.iter().all(|x| matches_schema(&s["items"], x))
        }),
        "string" => v.as_str().is_some_and(|x| {
            if let Some(options) = s["enum"].as_array() {
                options.contains(v)
            } else {
                let len = x.chars().count() as u64;
                !x.contains('\0')
                    && len >= s["minLength"].as_u64().unwrap()
                    && len <= s["maxLength"].as_u64().unwrap()
            }
        }),
        "boolean" => v.is_boolean(),
        "integer" | "number" => v.as_f64().is_some_and(|n| {
            (s["type"] == "number" || v.is_u64())
                && n >= s["minimum"].as_f64().unwrap()
                && n <= s["maximum"].as_f64().unwrap()
        }),
        _ => false,
    }
}
fn valid(name: &str, a: &Value) -> bool {
    schemas()
        .as_array()
        .unwrap()
        .iter()
        .any(|t| t["name"] == name && matches_schema(&t["inputSchema"], a))
}
pub fn listen(app: tauri::AppHandle) -> Result<()> {
    let path = endpoint()?;
    if let Ok(m) = path.symlink_metadata() {
        if !m.file_type().is_socket() || UnixStream::connect(&path).is_ok() {
            return Err("MCP 已被占用".into());
        }
        fs::remove_file(&path).map_err(err)?;
    }
    let listener = UnixListener::bind(path).map_err(err)?;
    thread::spawn(move || {
        for (id, s) in (1u64..).zip(listener.incoming().flatten()) {
            let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
            let _ = s.set_write_timeout(Some(WAIT));
            let Ok(req) = line(&mut BufReader::new(&s))
                .and_then(|l| serde_json::from_str::<Value>(&l).map_err(err))
            else {
                continue;
            };
            let reply = (|| -> Result<Value> {
                if training_only() {
                    if !matches!(req["name"].as_str(),Some("pitu_training_status" | "pitu_training_import")) {
                        return Err("后台训练会话仅允许使用训练库工具".into());
                    }
                } else if !ENABLED.load(Ordering::Acquire) {
                    return Err("请在底栏 MCP 中允许本机连接".into());
                }
                if !valid(req["name"].as_str().unwrap_or(""), &req["arguments"]) {
                    return Err("无效工具或参数".into());
                }
                let win = app.get_webview_window("main").ok_or("窗口未就绪")?;
                let (tx, rx) = mpsc::channel();
                *PENDING.lock().unwrap() = Some((id, tx));
                let result = win
                    .eval(format!(
                        "window.pituRequest({id},JSON.parse({}))",
                        json!(req.to_string())
                    ))
                    .map_err(err)
                    .and_then(|_| rx.recv_timeout(WAIT).map_err(|_| "窗口无响应".to_string()));
                PENDING.lock().unwrap().take();
                result
            })()
            .unwrap_or_else(|e| json!({"error":e}));
            let _ = writeln!(&s, "{reply}");
        }
    });
    Ok(())
}
fn forward(params: &Value) -> Result<Value> {
    let mut s = UnixStream::connect(endpoint()?).map_err(|_| "请先启动 P图不求人 MCP 版")?;
    s.set_read_timeout(Some(Duration::from_secs(95)))
        .map_err(err)?;
    writeln!(s, "{params}").map_err(err)?;
    serde_json::from_str(&line(&mut BufReader::new(s))?).map_err(err)
}
fn tools() -> Value {
    json!({"tools":schemas()})
}
pub fn serve(app_version: &str) {
    let mut stdin = io::stdin().lock();
    while let Ok(l) = line(&mut stdin) {
        let req = serde_json::from_str::<Value>(&l);
        let mut out = json!({"jsonrpc":"2.0","id":null});
        if let Ok(r) = req {
            out["id"] = r["id"].clone();
            if r["jsonrpc"] != "2.0" || !r["method"].is_string() {
                out["error"] = json!({"code":-32600,"message":"Invalid Request"})
            } else if r.get("id").is_none() {
                continue;
            } else {
                match r["method"].as_str().unwrap() {
                    "initialize" => {
                        let version = match r["params"]["protocolVersion"].as_str() {
                            Some(v @ ("2024-11-05" | "2025-03-26" | "2025-11-25")) => v,
                            _ => VERSION,
                        };
                        out["result"] = json!({"protocolVersion":version,"capabilities":{"tools":{}},"serverInfo":{"name":"pitu","version":app_version}})
                    }
                    "ping" => out["result"] = json!({}),
                    "tools/list" => out["result"] = tools(),
                    "tools/call" => {
                        let p = &r["params"];
                        let params = json!({"name":p["name"],"arguments":p.get("arguments").cloned().unwrap_or(json!({}))});
                        if valid(params["name"].as_str().unwrap_or(""), &params["arguments"]) {
                            let v = forward(&params).unwrap_or_else(|e| json!({"error":e}));
                            out["result"] = if let Some(data) = v["preview"].as_str() {
                                json!({"isError":false,"content":[{"type":"image","mimeType":"image/jpeg","data":data}]})
                            } else {
                                json!({"isError":v.get("error").is_some(),"content":[{"type":"text","text":v.to_string()}]})
                            };
                        } else {
                            out["error"] =
                                json!({"code":-32602,"message":"Invalid tool or arguments"})
                        }
                    }
                    _ => out["error"] = json!({"code":-32601,"message":"Method not found"}),
                }
            }
        } else {
            out["error"] = json!({"code":-32700,"message":"Parse error"})
        }
        if writeln!(io::stdout(), "{out}").is_err() {
            break;
        }
    }
}
struct Client {
    child: Child,
    rx: mpsc::Receiver<Value>,
    seq: u64,
    names: Vec<String>,
}
impl Drop for Client {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
static CLIENT: Mutex<Option<Client>> = Mutex::new(None);
pub fn shutdown() {
    CLIENT.lock().unwrap().take();
}
impl Client {
    fn send(&mut self, v: Value) -> Result<()> {
        let w = self.child.stdin.as_mut().ok_or("已断开")?;
        writeln!(w, "{v}").map_err(err)
    }
    fn request(&mut self, method: &str, params: Value) -> Result<Value> {
        self.seq += 1;
        self.send(json!({"jsonrpc":"2.0","method":method,"params":params,"id":self.seq}))?;
        let end = Instant::now() + Duration::from_secs(100);
        loop {
            if Instant::now() >= end {
                return Err("工具超时".into());
            }
            let v = self
                .rx
                .recv_timeout(end.saturating_duration_since(Instant::now()))
                .map_err(|e| format!("MCP 服务无响应或已退出 {e}"))?;
            if v["jsonrpc"] != "2.0" {
                return Err("无效 MCP 响应".into());
            }
            if v.get("method").is_some() {
                if let Some(id) = v.get("id") {
                    let mut reply = json!({"jsonrpc":"2.0","id":id});
                    if v["method"] == "ping" {
                        reply["result"] = json!({})
                    } else {
                        reply["error"] = json!({"code":-32601,"message":"Method not found"})
                    }
                    self.send(reply)?;
                }
                continue;
            }
            if v["id"] == self.seq {
                if let Some(e) = v.get("error") {
                    return Err(e.to_string());
                }
                return v.get("result").cloned().ok_or("响应缺少 result".into());
            }
        }
    }
    fn connect(argv: Vec<String>, app_version: &str) -> Result<(Client, Value)> {
        let mut child = Command::new(&argv[0])
            .args(&argv[1..])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(err)?;
        let mut r = BufReader::new(child.stdout.take().unwrap());
        let (tx, rx) = mpsc::sync_channel(16);
        thread::spawn(move || {
            while let Ok(s) = line(&mut r) {
                let Ok(v) = serde_json::from_str(&s) else {
                    break;
                };
                if tx.send(v).is_err() {
                    break;
                }
            }
        });
        let mut c = Client {
            child,
            rx,
            seq: 0,
            names: vec![],
        };
        let init=c.request("initialize",json!({"protocolVersion":VERSION,"clientInfo":{"name":"Pitu","version":app_version},"capabilities":{}}))?;
        if !matches!(
            init["protocolVersion"].as_str(),
            Some("2024-11-05" | "2025-03-26" | "2025-06-18" | "2025-11-25")
        ) {
            return Err("协议版本不兼容".into());
        }
        c.send(json!({"jsonrpc":"2.0","method":"notifications/initialized"}))?;
        let list = c.request("tools/list", json!({}))?;
        c.names = list["tools"]
            .as_array()
            .ok_or("未返回工具列表")?
            .iter()
            .filter_map(|v| v["name"].as_str().map(String::from))
            .collect();
        Ok((c, list))
    }
}
#[tauri::command]
pub async fn mcp_client(app: tauri::AppHandle, action: String, data: Value) -> Result<Value> {
    let app_version = app.package_info().version.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        if action == "connect" {
            let argv: Vec<String> = serde_json::from_value(data).map_err(err)?;
            if argv.is_empty()
                || !std::path::Path::new(&argv[0]).is_absolute()
                || argv.iter().any(|s| s.chars().any(char::is_control))
            {
                return Err("请填写绝对路径和参数".into());
            }
            let internal = argv.len() == 2
                && argv[1] == "--mcp"
                && std::env::current_exe().map_err(err)? == PathBuf::from(&argv[0]);
            if !internal
                && rfd::MessageDialog::new()
                    .set_title("启动本机 MCP 服务")
                    .set_description(format!(
                        "此程序将以你的用户权限运行。仅允许你信任的命令。\n{}",
                        json!(argv)
                    ))
                    .set_buttons(rfd::MessageButtons::OkCancel)
                    .show()
                    != rfd::MessageDialogResult::Ok
            {
                return Err("已取消".into());
            }
            let (c, list) = Client::connect(argv, &app_version)?;
            *CLIENT.lock().unwrap() = Some(c);
            return Ok(list);
        }
        let mut slot = CLIENT.lock().unwrap();
        match action.as_str() {
            "disconnect" => {
                slot.take();
                Ok(json!({}))
            }
            "call" => {
                let c = slot.as_mut().ok_or("尚未连接")?;
                if !data["arguments"].is_object() || !c.names.iter().any(|n| data["name"] == *n) {
                    return Err("无效工具或参数".into());
                }
                c.request(
                    "tools/call",
                    json!({"name":data["name"],"arguments":data["arguments"]}),
                )
            }
            _ => Err("无效操作".into()),
        }
    })
    .await
    .map_err(err)?
}
