// ANIK desktop shell (Tauri v2).
//
// On launch: choose a free loopback port and a 256 bit session token, start the frozen unit server (the sidecar,
// shipped as a resource) bound to 127.0.0.1 with both, wait for its health endpoint, then open the window with the
// port and token handed to the page. The sidecar is restarted when it dies, and stopped on quit. A screen lock locks
// the app. Touch ID unlock goes through a small LocalAuthentication helper. Exports go only through the save dialog.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use base64::Engine;
use tauri::{Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;

struct Sidecar {
    child: Mutex<Option<Child>>,
    quitting: AtomicBool,
    port: u16,
    token: String,
    bin: PathBuf,
    maps: PathBuf,
    log: PathBuf,
}

fn free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map(|a| a.port()).unwrap_or(48731)
}

fn new_token() -> String {
    let bytes: [u8; 32] = rand::random();
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn spawn(s: &Sidecar) -> std::io::Result<Child> {
    let log = fs::OpenOptions::new().create(true).append(true).open(&s.log)?;
    Command::new(&s.bin)
        .env("ANIK_PORT", s.port.to_string())
        .env("ANIK_SESSION_TOKEN", &s.token)
        .env("ANIK_MAPS_DIR", &s.maps)
        .env("ANIK_TEST", std::env::var("ANIK_TEST").unwrap_or_default())
        .stdout(Stdio::from(log.try_clone()?))
        .stderr(Stdio::from(log))
        .spawn()
}

/// GET /health on the loopback port with the session token; true on HTTP 200.
fn healthy(port: u16, token: &str) -> bool {
    let Ok(mut c) = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(500)) else { return false };
    let _ = c.set_read_timeout(Some(Duration::from_secs(3)));
    let req = format!("GET /health HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Anik-Token: {token}\r\nConnection: close\r\n\r\n");
    if c.write_all(req.as_bytes()).is_err() { return false; }
    let mut buf = [0u8; 16];
    matches!(c.read(&mut buf), Ok(n) if n >= 12 && &buf[9..12] == b"200")
}

fn wait_healthy(port: u16, token: &str, limit: Duration) -> bool {
    let t = Instant::now();
    while t.elapsed() < limit {
        if healthy(port, token) { return true; }
        thread::sleep(Duration::from_millis(250));
    }
    false
}

/// macOS: true while the login screen is locked (CGSessionCopyCurrentDictionary, CGSSessionScreenIsLocked).
#[cfg(target_os = "macos")]
fn screen_locked() -> bool {
    use core_foundation::base::TCFType;
    use core_foundation::boolean::CFBoolean;
    use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
    use core_foundation::string::CFString;
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" { fn CGSessionCopyCurrentDictionary() -> CFDictionaryRef; }
    unsafe {
        let r = CGSessionCopyCurrentDictionary();
        if r.is_null() { return false; }
        let d: CFDictionary<CFString, core_foundation::base::CFType> = CFDictionary::wrap_under_create_rule(r);
        d.find(CFString::from_static_string("CGSSessionScreenIsLocked"))
            .and_then(|v| v.downcast::<CFBoolean>())
            .map(|b| b == CFBoolean::true_value())
            .unwrap_or(false)
    }
}
#[cfg(not(target_os = "macos"))]
fn screen_locked() -> bool { false }

/// Touch ID (or the macOS login password as the system fallback). Ok(true) when the officer authenticated.
#[tauri::command]
fn touch_id(app: tauri::AppHandle) -> Result<bool, String> {
    let helper = app.path().resource_dir().map_err(|e| e.to_string())?.join("touchid");
    let st = Command::new(helper).status().map_err(|e| e.to_string())?;
    match st.code() { Some(0) => Ok(true), Some(2) => Err("Touch ID is not available on this Mac.".into()), _ => Ok(false) }
}

/// Saves an export through the macOS save dialog only. Returns the chosen path, or None when cancelled.
#[tauri::command]
fn save_export(app: tauri::AppHandle, name: String, base64: String) -> Result<Option<String>, String> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(base64).map_err(|e| e.to_string())?;
    let Some(path) = app.dialog().file().set_file_name(&name).blocking_save_file() else { return Ok(None) };
    let p = path.into_path().map_err(|e| e.to_string())?;
    fs::write(&p, bytes).map_err(|e| e.to_string())?;
    Ok(Some(p.display().to_string()))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![touch_id, save_export])
        .setup(|app| {
            let res = app.path().resource_dir()?;
            let data = app.path().app_data_dir()?;
            let logs = app.path().app_log_dir()?;
            fs::create_dir_all(&data)?;
            fs::create_dir_all(&logs)?;
            let sc = Arc::new(Sidecar {
                child: Mutex::new(None), quitting: AtomicBool::new(false), port: free_port(), token: new_token(),
                bin: res.join("sidecar").join("anik-unit"), maps: res.join("maps"), log: logs.join("unit-server.log"),
            });
            *sc.child.lock().unwrap() = Some(spawn(&sc)?);
            let up = wait_healthy(sc.port, &sc.token, Duration::from_secs(60));
            // The port file lets the installed app smoke test find the server. The token is written only when the app
            // was launched for testing (ANIK_TEST=1); a normal launch keeps it in memory.
            let mut info = serde_json::json!({ "port": sc.port, "pid": std::process::id(), "healthy": up });
            if std::env::var("ANIK_TEST").as_deref() == Ok("1") { info["token"] = serde_json::Value::String(sc.token.clone()); }
            fs::write(data.join("port.json"), info.to_string())?;

            // A test launch (ANIK_TEST=1) also hands the page a scripted tour for the smoke test's window captures.
            // The training password comes from the test environment (ANIK_TRAINING_PASSWORD), never from the build.
            let tour = if std::env::var("ANIK_TEST").as_deref() == Ok("1") {
                let pw = std::env::var("ANIK_TRAINING_PASSWORD").unwrap_or_default().replace(['\\', '\''], "");
                format!(", tour: {{ dwellMs: 7000, password: '{}', routes: ['/home', '/cases/CR-2026-0214/analysis', '/cases/CR-2026-0214/assistant/T-0001', '/cases/CR-2026-0214/analysis/location', '/cases/CR-2026-0214/boards/BD-01', '/security'] }}", pw)
            } else { String::new() };
            let init = format!("window.__ANIK__ = Object.freeze({{ api: 'http://127.0.0.1:{}', token: '{}', desktop: true{} }});", sc.port, sc.token, tour);
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("ANIK").inner_size(1440.0, 900.0).min_inner_size(1100.0, 720.0)
                .initialization_script(&init)
                .build()?;

            // Restart the unit server when it stops unexpectedly, and tell the page.
            let w = sc.clone();
            let h = app.handle().clone();
            thread::spawn(move || loop {
                thread::sleep(Duration::from_secs(2));
                if w.quitting.load(Ordering::SeqCst) { break; }
                let dead = { let mut g = w.child.lock().unwrap(); matches!(g.as_mut().map(|c| c.try_wait()), Some(Ok(Some(_)))) };
                if dead {
                    if let Ok(c) = spawn(&w) { *w.child.lock().unwrap() = Some(c); }
                    let ok = wait_healthy(w.port, &w.token, Duration::from_secs(60));
                    let _ = h.emit("sidecar-restarted", ok);
                }
            });
            // Lock the app when the screen locks.
            let h2 = app.handle().clone();
            thread::spawn(move || { let mut was = false; loop { thread::sleep(Duration::from_secs(2)); let now = screen_locked(); if now && !was { let _ = h2.emit("screen-locked", ()); } was = now; } });
            app.manage(sc);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("ANIK could not start")
        .run(|app, ev| {
            if let RunEvent::Exit = ev {
                let sc = app.state::<Arc<Sidecar>>();
                sc.quitting.store(true, Ordering::SeqCst);
                let child = sc.child.lock().unwrap().take();
                if let Some(mut c) = child { let _ = c.kill(); let _ = c.wait(); }
            }
        });
}
