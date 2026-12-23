use std::{fs, path::PathBuf, sync::Mutex};
use tauri::{Manager, WebviewWindow, WindowEvent};

pub struct WindowSize {
    file: PathBuf,
    state: Mutex<([u32; 2], bool, bool)>,
}

// A half-point title bar can round up on each macOS launch. Do not feed
// this one-pixel difference back into the next launch's requested size.
fn update(normal: &mut [u32; 2], measured: [u32; 2]) {
    for (previous, actual) in normal.iter_mut().zip(measured) {
        if previous.abs_diff(actual) > 1 {
            *previous = actual;
        }
    }
}

fn restore(saved: &[u8], bounds: [u32; 2]) -> [u32; 2] {
    let [w, h] = serde_json::from_slice::<[u32; 2]>(saved)
        .ok()
        .filter(|[w, h]| *w > 0 && *h > 0)
        .unwrap_or([1380, 860]);
    clamp([w, h], bounds)
}
fn clamp([w, h]: [u32; 2], bounds: [u32; 2]) -> [u32; 2] {
    [
        w.clamp(980, bounds[0].max(980)),
        h.clamp(640, bounds[1].max(640)),
    ]
}
fn decode(saved: &[u8], bounds: [u32; 2]) -> ([u32; 2], bool, bool) {
    // 2.0.1 stored just [width,height].
    if let Ok((normal, maximized, fullscreen)) =
        serde_json::from_slice::<([u32; 2], bool, bool)>(saved)
    {
        (clamp(normal, bounds), maximized && !fullscreen, fullscreen)
    } else {
        (restore(saved, bounds), false, false)
    }
}
impl WindowSize {
    pub fn load(file: PathBuf, monitor: Option<tauri::Monitor>) -> Self {
        let bounds = monitor
            .map(|m| {
                let size = m.work_area().size.to_logical::<u32>(m.scale_factor());
                [size.width, size.height.saturating_sub(32)]
            })
            .unwrap_or([16384, 16384]);
        let state = Mutex::new(decode(&fs::read(&file).unwrap_or_default(), bounds));
        Self { file, state }
    }
    pub fn size(&self) -> ([u32; 2], bool, bool) {
        *self.state.lock().unwrap()
    }
    fn capture(&self, win: &WebviewWindow) {
        if !matches!(win.is_minimized(), Ok(false)) {
            return;
        }
        let (Ok(full), Ok(max), Ok(size), Ok(scale)) = (
            win.is_fullscreen(),
            win.is_maximized(),
            win.inner_size(),
            win.scale_factor(),
        ) else {
            return;
        };
        let s = size.to_logical::<u32>(scale);
        if s.width < 980 || s.height < 640 {
            return;
        }
        let mut state = self.state.lock().unwrap();
        let before = *state;
        state.1 = max && !full;
        state.2 = full;
        if !full && !max {
            update(&mut state.0, [s.width, s.height]);
        }
        let changed = before != *state;
        drop(state);
        if changed {
            self.save();
        }
    }
    fn save(&self) {
        let bytes = serde_json::to_vec(&self.size()).unwrap();
        if fs::read(&self.file).ok().as_ref() == Some(&bytes) {
            return;
        }
        let tmp = self
            .file
            .with_extension(format!("{}.tmp", std::process::id()));
        if let Err(e) = fs::write(&tmp, bytes).and_then(|_| fs::rename(&tmp, &self.file)) {
            eprintln!("window size: {e}");
        }
    }
}
pub fn track(win: &WebviewWindow) {
    let handle = win.app_handle().clone();
    win.on_window_event(move |event| {
        if matches!(
            event,
            WindowEvent::Resized(_) | WindowEvent::CloseRequested { .. }
        ) {
            if let Some(w) = handle.get_webview_window("main") {
                handle.state::<WindowSize>().capture(&w);
            }
            if matches!(event, WindowEvent::CloseRequested { .. }) {
                handle.state::<WindowSize>().save();
            }
        }
    });
}
pub fn flush(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<WindowSize>() {
        if let Some(win) = app.get_webview_window("main") {
            state.capture(&win)
        }
        state.save();
    }
}
#[test]
fn restore_sizes() {
    assert_eq!(restore(b"[1111,711]", [1420, 850]), [1111, 711]);
    assert_eq!(restore(b"bad", [1600, 900]), [1380, 860]);
    assert_eq!(restore(b"[0,0]", [1600, 900]), [1380, 860]);
    assert_eq!(restore(b"[2000,1200]", [1280, 780]), [1280, 780]);
    assert_eq!(restore(b"[10,100]", [1300, 830]), [980, 640]);
}

#[test]
fn resize_and_restart() {
    let mut normal = [1140, 716];
    for _ in 0..10 {
        update(&mut normal, [1140, 717]);
    }
    assert_eq!(normal, [1140, 716]);
    update(&mut normal, [1250, 717]);
    assert_eq!(normal, [1250, 716]);
    update(&mut normal, [1250, 770]);
    assert_eq!(normal, [1250, 770]);
}

#[test]
fn modes_and_migration() {
    let screen = [1800, 1200];
    assert_eq!(decode(b"[1700,900]", screen), ([1700, 900], false, false));
    assert_eq!(
        decode(b"[[1700,900],true,false]", screen),
        ([1700, 900], true, false)
    );
    assert_eq!(
        decode(b"[[1700,900],true,true]", screen),
        ([1700, 900], false, true)
    );
}
