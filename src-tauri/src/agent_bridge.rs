use actix_cors::Cors;
use actix_web::{guard, guard::GuardContext, http::header, web, App, HttpResponse, HttpServer};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{OnceLock, RwLock};
use sysinfo::{ProcessesToUpdate, System};

// ============================================================
// 统一 JSON 响应格式
// ============================================================

#[derive(Serialize)]
struct ApiResponse<T: Serialize> {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    data: Option<T>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

impl<T: Serialize> ApiResponse<T> {
    fn success(data: T) -> Self {
        Self {
            ok: true,
            data: Some(data),
            error: None,
        }
    }
    fn err(msg: impl Into<String>) -> Self {
        Self {
            ok: false,
            data: None,
            error: Some(msg.into()),
        }
    }
}

// ============================================================
// 共享数据结构
// ============================================================

#[derive(Serialize)]
struct FileEntry {
    name: String,
    size: u64,
    is_dir: bool,
}

#[derive(Serialize)]
struct ExecResult {
    stdout: String,
    stderr: String,
    exit_code: i32,
}

#[derive(Serialize)]
struct ProcessEntry {
    name: String,
    pid: u32,
    memory_kb: u64,
}

#[derive(Serialize)]
struct WindowEntry {
    title: String,
    hwnd: usize,
    visible: bool,
}

#[derive(Serialize)]
struct SystemInfoResult {
    os: String,
    os_version: String,
    cpu_name: String,
    cpu_cores: usize,
    total_memory_gb: f64,
}

#[derive(Serialize)]
struct ScreenSize {
    width: u32,
    height: u32,
}

// ============================================================
// 请求体结构
// ============================================================

#[derive(Deserialize)]
struct WriteRequest {
    path: String,
    content: String,
}

#[derive(Deserialize)]
struct ExecRequest {
    cmd: String,
}

#[derive(Deserialize)]
struct FileMoveRequest {
    src: String,
    dest: String,
}

#[derive(Deserialize)]
struct FileCopyRequest {
    src: String,
    dest: String,
}

#[derive(Deserialize)]
struct FileDeleteRequest {
    path: String,
}

#[derive(Deserialize)]
struct DirCreateRequest {
    path: String,
}

#[derive(Deserialize)]
struct DirDeleteRequest {
    path: String,
    recursive: Option<bool>,
}

#[derive(Deserialize)]
struct ClipboardWriteRequest {
    text: String,
}

#[derive(Deserialize)]
struct ProcessKillRequest {
    pid: Option<u32>,
    name: Option<String>,
}

#[derive(Deserialize)]
struct WindowActivateRequest {
    hwnd: Option<usize>,
    title: Option<String>,
}

#[derive(Deserialize)]
struct BrowserOpenRequest {
    url: String,
}

/// 项目根目录
static WORKSPACE_ROOT: OnceLock<RwLock<Option<PathBuf>>> = OnceLock::new();
static AGENT_TOKEN: OnceLock<String> = OnceLock::new();

fn is_authorized(ctx: &GuardContext<'_>) -> bool {
    let expected = match AGENT_TOKEN.get() {
        Some(token) => token,
        None => return false,
    };
    ctx.head()
        .headers()
        .get("x-agent-token")
        .and_then(|value| value.to_str().ok())
        .map(|value| value == expected)
        .unwrap_or(false)
}

fn project_root_path() -> Option<PathBuf> {
    WORKSPACE_ROOT.get()?.read().ok()?.clone()
}

pub fn set_workspace_root(path: String) -> Result<String, String> {
    let resolved = fs::canonicalize(&path).map_err(|_| "workspace folder does not exist".to_string())?;
    if !resolved.is_dir() {
        return Err("workspace path must be a folder".to_string());
    }
    let state = WORKSPACE_ROOT.get_or_init(|| RwLock::new(None));
    *state.write().map_err(|_| "workspace lock is unavailable".to_string())? = Some(resolved.clone());
    Ok(resolved.to_string_lossy().to_string())
}

pub fn get_workspace_root() -> Option<String> {
    project_root_path().map(|path| path.to_string_lossy().to_string())
}

fn is_path_allowed(path: &Path) -> bool {
    let root = match project_root_path() {
        Some(root) => root,
        None => return false,
    };
    // File tools accept only absolute paths. This prevents a relative path from
    // being validated against the workspace but later used against process CWD.
    if !path.is_absolute() {
        return false;
    }
    let absolute = path.to_path_buf();

    if absolute.exists() {
        return fs::canonicalize(&absolute)
            .map(|resolved| resolved.starts_with(&root))
            .unwrap_or(false);
    }

    let mut ancestor = absolute.as_path();
    while !ancestor.exists() {
        ancestor = match ancestor.parent() {
            Some(parent) => parent,
            None => return false,
        };
    }

    fs::canonicalize(ancestor)
        .map(|resolved| resolved.starts_with(&root))
        .unwrap_or(false)
}

fn reject_unsafe_path() -> HttpResponse {
    HttpResponse::Ok().json(ApiResponse::<()>::err(
        "path is outside the allowed workspace",
    ))
}

// ============================================================
// 基础接口
// ============================================================

/// GET /ping
async fn ping() -> HttpResponse {
    HttpResponse::Ok().json(ApiResponse::success("pong"))
}

/// GET /list?path=
async fn list_dir(query: web::Query<HashMap<String, String>>) -> HttpResponse {
    let path = match query.get("path") {
        Some(p) => p.clone(),
        None => return HttpResponse::Ok().json(ApiResponse::<()>::err("missing 'path' parameter")),
    };

    let dir_path = Path::new(&path);
    if !is_path_allowed(dir_path) {
        return reject_unsafe_path();
    }
    if !dir_path.is_dir() {
        return HttpResponse::Ok()
            .json(ApiResponse::<()>::err("not a directory or does not exist"));
    }

    let mut entries: Vec<FileEntry> = Vec::new();
    match fs::read_dir(dir_path) {
        Ok(dir_entries) => {
            for entry in dir_entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                let (size, is_dir) = match entry.metadata() {
                    Ok(m) => (m.len(), m.is_dir()),
                    Err(_) => (0, false),
                };
                entries.push(FileEntry { name, size, is_dir });
            }
        }
        Err(e) => {
            return HttpResponse::Ok()
                .json(ApiResponse::<()>::err(format!("read dir error: {}", e)));
        }
    }

    HttpResponse::Ok().json(ApiResponse::success(entries))
}

/// GET /read?path=
async fn read_file(query: web::Query<HashMap<String, String>>) -> HttpResponse {
    let path = match query.get("path") {
        Some(p) => p.clone(),
        None => return HttpResponse::Ok().json(ApiResponse::<()>::err("missing 'path' parameter")),
    };

    let file_path = Path::new(&path);
    if !is_path_allowed(file_path) {
        return reject_unsafe_path();
    }
    if !file_path.is_file() {
        return HttpResponse::Ok().json(ApiResponse::<()>::err("not a file or does not exist"));
    }

    match fs::read_to_string(file_path) {
        Ok(content) => HttpResponse::Ok().json(ApiResponse::success(content)),
        Err(e) => {
            HttpResponse::Ok().json(ApiResponse::<()>::err(format!("read file error: {}", e)))
        }
    }
}

/// POST /write
async fn write_file(body: web::Json<WriteRequest>) -> HttpResponse {
    let file_path = Path::new(&body.path);
    if !is_path_allowed(file_path) {
        return reject_unsafe_path();
    }

    if let Some(parent) = file_path.parent() {
        if !parent.as_os_str().is_empty() {
            if let Err(e) = fs::create_dir_all(parent) {
                return HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
                    "create parent dir error: {}",
                    e
                )));
            }
        }
    }

    match fs::write(file_path, &body.content) {
        Ok(_) => HttpResponse::Ok().json(ApiResponse::success("written")),
        Err(e) => {
            HttpResponse::Ok().json(ApiResponse::<()>::err(format!("write file error: {}", e)))
        }
    }
}

/// POST /write/draft -- create only, never overwrite an existing file.
async fn write_draft(body: web::Json<WriteRequest>) -> HttpResponse {
    let file_path = Path::new(&body.path);
    if !is_path_allowed(file_path) {
        return reject_unsafe_path();
    }
    if file_path.exists() {
        return HttpResponse::Ok().json(ApiResponse::<()>::err("draft target already exists; overwrite is not allowed"));
    }
    if let Some(parent) = file_path.parent() {
        if let Err(e) = fs::create_dir_all(parent) {
            return HttpResponse::Ok().json(ApiResponse::<()>::err(format!("create parent dir error: {}", e)));
        }
    }
    match fs::write(file_path, &body.content) {
        Ok(_) => HttpResponse::Ok().json(ApiResponse::success("draft created")),
        Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!("write draft error: {}", e))),
    }
}

/// POST /exec
async fn exec_cmd(body: web::Json<ExecRequest>) -> HttpResponse {
    let cwd = project_root_path().map(|path| path.to_string_lossy().to_string()).unwrap_or_else(|| {
        std::env::current_dir()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|_| ".".to_string())
    });

    #[cfg(target_os = "windows")]
    let output = Command::new("cmd")
        .args(["/C", &body.cmd])
        .current_dir(&cwd)
        .output();

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("sh")
        .args(["-c", &body.cmd])
        .current_dir(&cwd)
        .output();

    match output {
        Ok(out) => {
            let result = ExecResult {
                stdout: String::from_utf8_lossy(&out.stdout).to_string(),
                stderr: String::from_utf8_lossy(&out.stderr).to_string(),
                exit_code: out.status.code().unwrap_or(-1),
            };
            HttpResponse::Ok().json(ApiResponse::success(result))
        }
        Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!("exec error: {}", e))),
    }
}

// ============================================================
// 第一组：文件系统增强
// ============================================================

/// POST /file/move
async fn file_move(body: web::Json<FileMoveRequest>) -> HttpResponse {
    let src = Path::new(&body.src);
    let dest = Path::new(&body.dest);
    if !is_path_allowed(src) || !is_path_allowed(dest) {
        return reject_unsafe_path();
    }

    if !src.exists() {
        return HttpResponse::Ok().json(ApiResponse::<()>::err("source does not exist"));
    }
    if dest.exists() {
        return HttpResponse::Ok().json(ApiResponse::<()>::err("destination already exists; overwrite is not allowed"));
    }

    // 自动创建目标父目录
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            if let Err(e) = fs::create_dir_all(parent) {
                return HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
                    "create dest parent dir error: {}",
                    e
                )));
            }
        }
    }

    match fs::rename(src, dest) {
        Ok(_) => HttpResponse::Ok().json(ApiResponse::success("moved")),
        Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!("move error: {}", e))),
    }
}

/// POST /file/copy
async fn file_copy(body: web::Json<FileCopyRequest>) -> HttpResponse {
    let src = Path::new(&body.src);
    let dest = Path::new(&body.dest);
    if !is_path_allowed(src) || !is_path_allowed(dest) {
        return reject_unsafe_path();
    }

    if !src.exists() {
        return HttpResponse::Ok().json(ApiResponse::<()>::err("source does not exist"));
    }

    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            if let Err(e) = fs::create_dir_all(parent) {
                return HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
                    "create dest parent dir error: {}",
                    e
                )));
            }
        }
    }

    // 如果源是目录则递归复制
    if src.is_dir() {
        match copy_dir_recursive(src, dest) {
            Ok(_) => HttpResponse::Ok().json(ApiResponse::success("copied")),
            Err(e) => {
                HttpResponse::Ok().json(ApiResponse::<()>::err(format!("copy dir error: {}", e)))
            }
        }
    } else {
        match fs::copy(src, dest) {
            Ok(_) => HttpResponse::Ok().json(ApiResponse::success("copied")),
            Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!("copy error: {}", e))),
        }
    }
}

fn copy_dir_recursive(src: &Path, dest: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dest)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let src_path = entry.path();
        let dest_path = dest.join(entry.file_name());
        if src_path.is_dir() {
            copy_dir_recursive(&src_path, &dest_path)?;
        } else {
            fs::copy(&src_path, &dest_path)?;
        }
    }
    Ok(())
}

/// POST /file/delete
async fn file_delete(body: web::Json<FileDeleteRequest>) -> HttpResponse {
    let path = Path::new(&body.path);
    if !is_path_allowed(path) {
        return reject_unsafe_path();
    }
    if !path.exists() {
        return HttpResponse::Ok().json(ApiResponse::<()>::err("path does not exist"));
    }

    if path.is_dir() {
        // 只删除空目录
        match fs::remove_dir(path) {
            Ok(_) => HttpResponse::Ok().json(ApiResponse::success("deleted")),
            Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
                "delete dir error (not empty?): {}",
                e
            ))),
        }
    } else {
        match fs::remove_file(path) {
            Ok(_) => HttpResponse::Ok().json(ApiResponse::success("deleted")),
            Err(e) => {
                HttpResponse::Ok().json(ApiResponse::<()>::err(format!("delete file error: {}", e)))
            }
        }
    }
}

/// POST /dir/create
async fn dir_create(body: web::Json<DirCreateRequest>) -> HttpResponse {
    if !is_path_allowed(Path::new(&body.path)) {
        return reject_unsafe_path();
    }
    match fs::create_dir_all(&body.path) {
        Ok(_) => HttpResponse::Ok().json(ApiResponse::success("created")),
        Err(e) => {
            HttpResponse::Ok().json(ApiResponse::<()>::err(format!("create dir error: {}", e)))
        }
    }
}

/// POST /dir/delete
async fn dir_delete(body: web::Json<DirDeleteRequest>) -> HttpResponse {
    let path = Path::new(&body.path);
    if !is_path_allowed(path) {
        return reject_unsafe_path();
    }
    if !path.is_dir() {
        return HttpResponse::Ok()
            .json(ApiResponse::<()>::err("not a directory or does not exist"));
    }

    let recursive = body.recursive.unwrap_or(false);
    if recursive {
        match fs::remove_dir_all(path) {
            Ok(_) => HttpResponse::Ok().json(ApiResponse::success("deleted")),
            Err(e) => {
                HttpResponse::Ok().json(ApiResponse::<()>::err(format!("delete dir error: {}", e)))
            }
        }
    } else {
        match fs::remove_dir(path) {
            Ok(_) => HttpResponse::Ok().json(ApiResponse::success("deleted")),
            Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
                "delete dir error (not empty?): {}",
                e
            ))),
        }
    }
}

/// GET /file/search?dir=&pattern=
async fn file_search(query: web::Query<HashMap<String, String>>) -> HttpResponse {
    let dir = match query.get("dir") {
        Some(d) => d.clone(),
        None => return HttpResponse::Ok().json(ApiResponse::<()>::err("missing 'dir' parameter")),
    };
    let pattern = match query.get("pattern") {
        Some(p) => p.to_lowercase(),
        None => {
            return HttpResponse::Ok().json(ApiResponse::<()>::err("missing 'pattern' parameter"))
        }
    };

    let dir_path = Path::new(&dir);
    if !is_path_allowed(dir_path) {
        return reject_unsafe_path();
    }
    if !dir_path.is_dir() {
        return HttpResponse::Ok()
            .json(ApiResponse::<()>::err("not a directory or does not exist"));
    }

    let mut results: Vec<String> = Vec::new();
    search_files(dir_path, &pattern, &mut results, 0, 500);

    HttpResponse::Ok().json(ApiResponse::success(results))
}

fn search_files(dir: &Path, pattern: &str, results: &mut Vec<String>, depth: usize, max: usize) {
    if depth > 10 || results.len() >= max {
        return;
    }
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            if results.len() >= max {
                break;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            let path = entry.path().to_string_lossy().to_string();
            if name.to_lowercase().contains(pattern) {
                results.push(path);
            }
            if entry.path().is_dir() {
                search_files(&entry.path(), pattern, results, depth + 1, max);
            }
        }
    }
}

// ============================================================
// 第二组：剪贴板操作
// ============================================================

/// GET /clipboard/read
async fn clipboard_read() -> HttpResponse {
    match arboard::Clipboard::new() {
        Ok(mut clipboard) => match clipboard.get_text() {
            Ok(text) => HttpResponse::Ok().json(ApiResponse::success(text)),
            Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
                "clipboard read error: {}",
                e
            ))),
        },
        Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
            "clipboard init error: {}",
            e
        ))),
    }
}

/// POST /clipboard/write
async fn clipboard_write(body: web::Json<ClipboardWriteRequest>) -> HttpResponse {
    match arboard::Clipboard::new() {
        Ok(mut clipboard) => match clipboard.set_text(&body.text) {
            Ok(_) => HttpResponse::Ok().json(ApiResponse::success("copied")),
            Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
                "clipboard write error: {}",
                e
            ))),
        },
        Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
            "clipboard init error: {}",
            e
        ))),
    }
}

// ============================================================
// 第三组：进程管理
// ============================================================

/// GET /process/list
async fn process_list() -> HttpResponse {
    let mut sys = System::new_all();
    sys.refresh_processes(ProcessesToUpdate::All, true);

    let entries: Vec<ProcessEntry> = sys
        .processes()
        .values()
        .map(|p| ProcessEntry {
            name: p.name().to_string_lossy().to_string(),
            pid: p.pid().as_u32(),
            memory_kb: p.memory(),
        })
        .collect();

    HttpResponse::Ok().json(ApiResponse::success(entries))
}

/// POST /process/kill
async fn process_kill(body: web::Json<ProcessKillRequest>) -> HttpResponse {
    let mut sys = System::new_all();
    sys.refresh_processes(ProcessesToUpdate::All, true);

    if let Some(pid) = body.pid {
        let pid_val = sysinfo::Pid::from_u32(pid);
        match sys.process(pid_val) {
            Some(process) => {
                if process.kill() {
                    HttpResponse::Ok().json(ApiResponse::success("killed"))
                } else {
                    HttpResponse::Ok().json(ApiResponse::<()>::err("failed to kill process"))
                }
            }
            None => HttpResponse::Ok().json(ApiResponse::<()>::err("process not found")),
        }
    } else if let Some(name) = &body.name {
        let name_lower = name.to_lowercase();
        let mut killed = false;
        for process in sys.processes().values() {
            if process.name().to_string_lossy().to_lowercase() == name_lower {
                process.kill();
                killed = true;
            }
        }
        if killed {
            HttpResponse::Ok().json(ApiResponse::success("killed"))
        } else {
            HttpResponse::Ok().json(ApiResponse::<()>::err("no process found with that name"))
        }
    } else {
        HttpResponse::Ok().json(ApiResponse::<()>::err("provide either 'pid' or 'name'"))
    }
}

// ============================================================
// 第四组：窗口管理（仅 Windows）
// ============================================================

#[cfg(target_os = "windows")]
mod win_utils {
    use super::{ApiResponse, HttpResponse, WindowActivateRequest, WindowEntry};
    use actix_web::web;
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextW, IsWindowVisible, SetForegroundWindow, ShowWindow, SW_RESTORE,
    };

    struct WindowInfo {
        hwnd: HWND,
        title: String,
        visible: bool,
    }

    fn enumerate_windows() -> Vec<WindowInfo> {
        let mut windows: Vec<WindowInfo> = Vec::new();
        let windows_ptr = &mut windows as *mut Vec<WindowInfo> as LPARAM;

        unsafe {
            EnumWindows(Some(enum_windows_callback), windows_ptr);
        }

        windows
    }

    unsafe extern "system" fn enum_windows_callback(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let windows = &mut *(lparam as *mut Vec<WindowInfo>);

        let mut buf = [0u16; 512];
        let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);

        let title = if len > 0 {
            OsString::from_wide(&buf[..len as usize])
                .to_string_lossy()
                .to_string()
        } else {
            String::new()
        };

        let visible = IsWindowVisible(hwnd) != 0;

        // 只收集有标题的窗口
        if !title.is_empty() {
            windows.push(WindowInfo {
                hwnd,
                title,
                visible,
            });
        }

        1 // continue
    }

    pub fn list_windows() -> HttpResponse {
        let wins = enumerate_windows();
        let entries: Vec<WindowEntry> = wins
            .into_iter()
            .map(|w| WindowEntry {
                title: w.title,
                hwnd: w.hwnd as usize,
                visible: w.visible,
            })
            .collect();
        HttpResponse::Ok().json(ApiResponse::success(entries))
    }

    pub fn activate_window(body: web::Json<WindowActivateRequest>) -> HttpResponse {
        let wins = enumerate_windows();

        let target = if let Some(hwnd) = body.hwnd {
            wins.into_iter().find(|w| w.hwnd as usize == hwnd)
        } else if let Some(title) = &body.title {
            let title_lower = title.to_lowercase();
            wins.into_iter()
                .find(|w| w.title.to_lowercase().contains(&title_lower))
        } else {
            return HttpResponse::Ok()
                .json(ApiResponse::<()>::err("provide either 'hwnd' or 'title'"));
        };

        match target {
            Some(w) => unsafe {
                ShowWindow(w.hwnd, SW_RESTORE);
                SetForegroundWindow(w.hwnd);
                HttpResponse::Ok().json(ApiResponse::success("activated"))
            },
            None => HttpResponse::Ok().json(ApiResponse::<()>::err("window not found")),
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod win_utils {
    use super::{ApiResponse, HttpResponse};
    use actix_web::web;

    pub fn list_windows() -> HttpResponse {
        HttpResponse::Ok().json(ApiResponse::<()>::err(
            "window management is only supported on Windows",
        ))
    }

    pub fn activate_window(_body: &()) -> HttpResponse {
        HttpResponse::Ok().json(ApiResponse::<()>::err(
            "window management is only supported on Windows",
        ))
    }
}

/// GET /window/list
async fn window_list() -> HttpResponse {
    #[cfg(target_os = "windows")]
    {
        win_utils::list_windows()
    }
    #[cfg(not(target_os = "windows"))]
    {
        win_utils::list_windows()
    }
}

/// POST /window/activate
async fn window_activate(body: web::Json<WindowActivateRequest>) -> HttpResponse {
    #[cfg(target_os = "windows")]
    {
        win_utils::activate_window(body)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = body;
        win_utils::list_windows()
    }
}

// ============================================================
// 第五组：浏览器操作
// ============================================================

/// GET /browser/tabs
async fn browser_tabs() -> HttpResponse {
    // 通过读取 Chrome/Edge 的本地 Session 文件来获取标签页
    // 这是一个简化的实现，尝试读取 Chrome 和 Edge 的当前 session
    let mut tabs: Vec<String> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        let _app_data = std::env::var("LOCALAPPDATA").unwrap_or_default();

        // 简化方案：用 PowerShell 获取浏览器窗口标题
        let ps_script = r#"
            Add-Type -TypeDefinition @"
            using System;
            using System.Runtime.InteropServices;
            public class Win32 {
                [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
                [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);
            }
"@
            # 获取所有可见窗口标题中包含浏览器特征的
            $browsers = @('Chrome', 'Edge', 'Firefox', 'Opera')
            Get-Process | Where-Object { $_.MainWindowTitle -ne '' -and ($browsers | Where-Object { $_.ProcessName -like "*$_*" }) } | ForEach-Object { $_.MainWindowTitle }
        "#;

        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", ps_script])
            .output();

        if let Ok(out) = output {
            let stdout = String::from_utf8_lossy(&out.stdout).to_string();
            for line in stdout.lines() {
                let trimmed = line.trim();
                if !trimmed.is_empty() {
                    tabs.push(trimmed.to_string());
                }
            }
        }
    }

    if tabs.is_empty() {
        return HttpResponse::Ok().json(ApiResponse::<()>::err(
            "no browser tabs found or browser not running",
        ));
    }

    HttpResponse::Ok().json(ApiResponse::success(tabs))
}

/// POST /browser/open
async fn browser_open(body: web::Json<BrowserOpenRequest>) -> HttpResponse {
    match open::that(&body.url) {
        Ok(_) => HttpResponse::Ok().json(ApiResponse::success("opened")),
        Err(e) => {
            HttpResponse::Ok().json(ApiResponse::<()>::err(format!("open browser error: {}", e)))
        }
    }
}

// ============================================================
// 第六组：系统信息
// ============================================================

/// GET /system/info
async fn system_info() -> HttpResponse {
    let mut sys = System::new_all();
    sys.refresh_all();

    let info = SystemInfoResult {
        os: System::name().unwrap_or_else(|| "Unknown".to_string()),
        os_version: System::long_os_version().unwrap_or_else(|| "Unknown".to_string()),
        cpu_name: sys
            .cpus()
            .first()
            .map(|c| c.brand().to_string())
            .unwrap_or_else(|| "Unknown".to_string()),
        cpu_cores: sys.physical_core_count().unwrap_or(0),
        total_memory_gb: sys.total_memory() as f64 / 1073741824.0,
    };

    HttpResponse::Ok().json(ApiResponse::success(info))
}

/// GET /system/uptime
async fn system_uptime() -> HttpResponse {
    let uptime_secs = System::uptime();
    let hours = uptime_secs / 3600;
    let minutes = (uptime_secs % 3600) / 60;
    let seconds = uptime_secs % 60;
    let formatted = format!("{}h {}m {}s", hours, minutes, seconds);
    HttpResponse::Ok().json(ApiResponse::success(formatted))
}

/// GET /screen/size
async fn screen_size() -> HttpResponse {
    #[cfg(target_os = "windows")]
    {
        let output = Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Screen]::AllScreens | ForEach-Object { \"$($_.Bounds.Width)x$($_.Bounds.Height)\" }",
            ])
            .output();

        match output {
            Ok(out) => {
                let stdout = String::from_utf8_lossy(&out.stdout);
                let sizes: Vec<ScreenSize> = stdout
                    .lines()
                    .filter_map(|line| {
                        let line = line.trim();
                        let parts: Vec<&str> = line.split('x').collect();
                        if parts.len() == 2 {
                            let w = parts[0].trim().parse::<u32>().ok()?;
                            let h = parts[1].trim().parse::<u32>().ok()?;
                            Some(ScreenSize {
                                width: w,
                                height: h,
                            })
                        } else {
                            None
                        }
                    })
                    .collect();

                if sizes.is_empty() {
                    return HttpResponse::Ok()
                        .json(ApiResponse::<()>::err("failed to detect screen size"));
                }
                HttpResponse::Ok().json(ApiResponse::success(sizes))
            }
            Err(e) => HttpResponse::Ok().json(ApiResponse::<()>::err(format!(
                "detect screen error: {}",
                e
            ))),
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        HttpResponse::Ok().json(ApiResponse::<()>::err(
            "screen size detection is only supported on Windows",
        ))
    }
}

// ============================================================
// 启动服务
// ============================================================

pub fn start_server(agent_token: String) {
    WORKSPACE_ROOT.get_or_init(|| RwLock::new(None));
    AGENT_TOKEN.set(agent_token).ok();

    std::thread::spawn(|| {
        let rt = actix_web::rt::System::new();
        rt.block_on(async {
            match HttpServer::new(|| {
                // The bridge is loopback-only and every endpoint still requires the
                // per-launch token.  CORS is limited to Janet's production and Vite
                // development WebView origins so browser fetches can reach it.
                let cors = Cors::default()
                    .allowed_origin("http://tauri.localhost")
                    .allowed_origin("https://tauri.localhost")
                    .allowed_origin("http://localhost:1420")
                    .allowed_methods(vec!["GET", "POST"])
                    .allowed_headers(vec![header::CONTENT_TYPE, header::HeaderName::from_static("x-agent-token")]);
                App::new().wrap(cors).service(
                    web::scope("")
                        .guard(guard::fn_guard(is_authorized))
                        // 基础接口
                        .route("/ping", web::get().to(ping))
                        .route("/list", web::get().to(list_dir))
                        .route("/read", web::get().to(read_file))
                        .route("/write", web::post().to(write_file))
                        .route("/write/draft", web::post().to(write_draft))
                        .route("/exec", web::post().to(exec_cmd))
                        // 文件系统增强
                        .route("/file/move", web::post().to(file_move))
                        .route("/file/copy", web::post().to(file_copy))
                        .route("/file/delete", web::post().to(file_delete))
                        .route("/file/search", web::get().to(file_search))
                        .route("/dir/create", web::post().to(dir_create))
                        .route("/dir/delete", web::post().to(dir_delete))
                        // 剪贴板
                        .route("/clipboard/read", web::get().to(clipboard_read))
                        .route("/clipboard/write", web::post().to(clipboard_write))
                        // 进程管理
                        .route("/process/list", web::get().to(process_list))
                        .route("/process/kill", web::post().to(process_kill))
                        // 窗口管理
                        .route("/window/list", web::get().to(window_list))
                        .route("/window/activate", web::post().to(window_activate))
                        // 浏览器
                        .route("/browser/tabs", web::get().to(browser_tabs))
                        .route("/browser/open", web::post().to(browser_open))
                        // 系统信息
                        .route("/system/info", web::get().to(system_info))
                        .route("/system/uptime", web::get().to(system_uptime))
                        .route("/screen/size", web::get().to(screen_size)),
                )
            })
            .bind("127.0.0.1:18764")
            {
                Ok(server) => {
                    println!("[agent_bridge] HTTP server started on 127.0.0.1:18764");
                    if let Err(e) = server.run().await {
                        eprintln!("[agent_bridge] server error: {}", e);
                    }
                }
                Err(e) => {
                    eprintln!("[agent_bridge] bind failed: {}", e);
                }
            }
        });
    });
}
