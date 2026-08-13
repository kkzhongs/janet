mod agent_bridge;
mod mcp_bridge;
mod voice_runtime;

use std::sync::atomic::{AtomicBool, Ordering};
use std::{
    fs,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::GlobalShortcutExt;
use tauri_plugin_sql::{Migration, MigrationKind};

static PET_VISIBLE: AtomicBool = AtomicBool::new(false);
static AGENT_BRIDGE_TOKEN: std::sync::OnceLock<String> = std::sync::OnceLock::new();

#[derive(serde::Serialize)]
struct PetMonitorBounds {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
fn get_os_type() -> String {
    #[cfg(target_os = "windows")]
    return "windows".to_string();
    #[cfg(target_os = "macos")]
    return "macos".to_string();
    #[cfg(target_os = "linux")]
    return "linux".to_string();
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    return "unknown".to_string();
}

#[tauri::command]
fn get_agent_bridge_token() -> String {
    AGENT_BRIDGE_TOKEN.get().cloned().unwrap_or_default()
}

#[tauri::command]
fn set_agent_workspace(path: String) -> Result<String, String> {
    agent_bridge::set_workspace_root(path)
}

#[tauri::command]
fn get_agent_workspace() -> Option<String> {
    agent_bridge::get_workspace_root()
}

#[tauri::command]
fn mcp_list_tools(
    config: mcp_bridge::McpServerLaunch,
) -> Result<Vec<mcp_bridge::McpToolDescriptor>, String> {
    mcp_bridge::list_tools(config)
}

#[tauri::command]
fn mcp_call_tool(
    config: mcp_bridge::McpServerLaunch,
    tool_name: String,
    arguments: serde_json::Value,
) -> Result<serde_json::Value, String> {
    mcp_bridge::call_tool(config, tool_name, arguments)
}
#[tauri::command]
fn voice_service_status() -> voice_runtime::VoiceServiceStatus {
    voice_runtime::status()
}
#[tauri::command]
fn ensure_voice_service(
    config: voice_runtime::VoiceRuntimeConfig,
) -> Result<voice_runtime::VoiceServiceStatus, String> {
    voice_runtime::ensure(config)
}
#[tauri::command]
fn shutdown_voice_service() {
    voice_runtime::shutdown()
}

const CREDENTIAL_SERVICE: &str = "janet-desktop";

fn credential_entry(name: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(CREDENTIAL_SERVICE, name).map_err(|error| error.to_string())
}

#[tauri::command]
fn save_credential(name: String, value: String) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("credential name cannot be empty".to_string());
    }
    if value.is_empty() {
        return credential_entry(&name)?
            .delete_credential()
            .or_else(|error| {
                // Removing a missing credential is equivalent to the desired final state.
                if error.to_string().to_lowercase().contains("not found") {
                    Ok(())
                } else {
                    Err(error)
                }
            })
            .map_err(|error| error.to_string());
    }
    credential_entry(&name)?
        .set_password(&value)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn load_credential(name: String) -> Result<Option<String>, String> {
    if name.trim().is_empty() {
        return Err("credential name cannot be empty".to_string());
    }
    match credential_entry(&name)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(error) if error.to_string().to_lowercase().contains("not found") => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

/// Creates a recoverable copy only after the frontend has closed its SQLite handle.
#[tauri::command]
fn backup_memory_database(app: tauri::AppHandle) -> Result<String, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let database_path = app_data_dir.join("janet_memory.db");
    if !database_path.is_file() {
        return Err("Janet memory database does not exist yet".to_string());
    }

    let backup_dir = app_data_dir.join("memory-backups");
    fs::create_dir_all(&backup_dir).map_err(|error| error.to_string())?;
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_millis();
    let backup_path = backup_dir.join(format!("janet_memory_{timestamp}.db"));
    fs::copy(&database_path, &backup_path).map_err(|error| error.to_string())?;
    Ok(backup_path.to_string_lossy().to_string())
}

fn create_agent_bridge_token() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("failed to generate agent bridge token");
    bytes.iter().map(|byte| format!("{:02x}", byte)).collect()
}

fn do_create_pet_window(app: &tauri::AppHandle) -> Result<(), String> {
    let label = "janet-pet";

    if let Some(window) = app.get_webview_window(label) {
        window.show().map_err(|e| e.to_string())?;
        PET_VISIBLE.store(true, Ordering::SeqCst);
        return Ok(());
    }

    Err("janet-pet window not found — make sure it is declared in tauri.conf.json".to_string())
}

fn init_pet_window_shadow(app: &tauri::App) {
    if let Some(window) = app.get_webview_window("janet-pet") {
        #[cfg(windows)]
        let _ = window.set_shadow(false);
    }
}

#[tauri::command]
fn create_pet_window(app: tauri::AppHandle) -> Result<(), String> {
    do_create_pet_window(&app)
}

#[tauri::command]
fn hide_pet_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("janet-pet") {
        window.hide().map_err(|e| e.to_string())?;
        PET_VISIBLE.store(false, Ordering::SeqCst);
    }
    Ok(())
}

#[tauri::command]
fn close_pet_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("janet-pet") {
        window.hide().map_err(|e| e.to_string())?;
        PET_VISIBLE.store(false, Ordering::SeqCst);
    }
    Ok(())
}

#[tauri::command]
fn toggle_pet_window(app: tauri::AppHandle) -> Result<(), String> {
    if PET_VISIBLE.load(Ordering::SeqCst) {
        if let Some(window) = app.get_webview_window("janet-pet") {
            let visible = window.is_visible().map_err(|e| e.to_string())?;
            if visible {
                window.hide().map_err(|e| e.to_string())?;
                PET_VISIBLE.store(false, Ordering::SeqCst);
                return Ok(());
            }
        }
    }
    do_create_pet_window(&app)
}

#[tauri::command]
fn set_pet_position(app: tauri::AppHandle, x: i32, y: i32) -> Result<(), String> {
    use tauri::Position;
    if let Some(window) = app.get_webview_window("janet-pet") {
        window
            .set_position(Position::Physical(tauri::PhysicalPosition::new(x, y)))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn get_pet_monitor_bounds(app: tauri::AppHandle) -> Result<Option<PetMonitorBounds>, String> {
    if let Some(window) = app.get_webview_window("janet-pet") {
        let monitor = window.current_monitor().map_err(|e| e.to_string())?;
        return Ok(monitor.map(|m| {
            let position = m.position();
            let size = m.size();
            PetMonitorBounds {
                x: position.x,
                y: position.y,
                width: size.width,
                height: size.height,
            }
        }));
    }
    Ok(None)
}

#[tauri::command]
fn focus_main_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn is_pet_window_visible() -> bool {
    PET_VISIBLE.load(Ordering::SeqCst)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "create_initial_memory_tables",
            sql: "
                CREATE TABLE IF NOT EXISTS event_stream (
                    id TEXT PRIMARY KEY,
                    timestamp INTEGER NOT NULL,
                    type TEXT NOT NULL,
                    content TEXT NOT NULL,
                    location TEXT,
                    mood_impact INTEGER DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS user_memory (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    category TEXT,
                    updated_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS chat_history (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    timestamp INTEGER NOT NULL
                );
                
                CREATE INDEX IF NOT EXISTS idx_chat_history_conv ON chat_history(conversation_id);
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "create_diary_entries_table",
            sql: "
                CREATE TABLE IF NOT EXISTS diary_entries (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL UNIQUE,
                    title TEXT NOT NULL,
                    summary TEXT,
                    content TEXT NOT NULL,
                    mood_score INTEGER DEFAULT 0,
                    source_event_count INTEGER DEFAULT 0,
                    generated_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_diary_entries_date ON diary_entries(date);
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "create_conversation_summaries_table",
            sql: "
                CREATE TABLE IF NOT EXISTS conversation_summaries (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    topics TEXT,
                    message_count INTEGER DEFAULT 0,
                    start_time INTEGER NOT NULL,
                    end_time INTEGER NOT NULL,
                    created_at INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_summaries_conv ON conversation_summaries(conversation_id);
                CREATE INDEX IF NOT EXISTS idx_summaries_time ON conversation_summaries(end_time DESC);
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "add_memory_access_count",
            sql: "
                ALTER TABLE user_memory ADD COLUMN access_count INTEGER DEFAULT 1;
                ALTER TABLE user_memory ADD COLUMN weight REAL DEFAULT 1.0;
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "create_memory_embedding_table",
            sql: "
                CREATE TABLE IF NOT EXISTS memory_embedding (
                    memory_key TEXT PRIMARY KEY,
                    embedding BLOB NOT NULL,
                    model TEXT NOT NULL DEFAULT 'text-embedding-3-small',
                    dimensions INTEGER NOT NULL DEFAULT 1536,
                    updated_at INTEGER NOT NULL
                );
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "create_memory_versions_table",
            sql: "
                CREATE TABLE IF NOT EXISTS memory_versions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    memory_key TEXT NOT NULL,
                    old_value TEXT NOT NULL,
                    new_value TEXT NOT NULL,
                    changed_at INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_memory_versions_key ON memory_versions(memory_key);
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "create_generated_images_and_nsfw_bank_tables",
            sql: "
                CREATE TABLE IF NOT EXISTS generated_images (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    original_url TEXT,
                    local_path TEXT NOT NULL,
                    category TEXT DEFAULT 'daily',
                    prompt TEXT,
                    created_at INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_generated_images_category ON generated_images(category);

                CREATE TABLE IF NOT EXISTS nsfw_bank (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    category TEXT NOT NULL,
                    local_path TEXT NOT NULL,
                    prompt_hash TEXT,
                    use_count INTEGER DEFAULT 0,
                    created_at INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_nsfw_bank_category ON nsfw_bank(category);
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "create_tool_execution_log_table",
            sql: "
                CREATE TABLE IF NOT EXISTS tool_execution_log (
                    id TEXT PRIMARY KEY,
                    tool_name TEXT NOT NULL,
                    source TEXT NOT NULL,
                    risk TEXT NOT NULL,
                    status TEXT NOT NULL,
                    args_json TEXT NOT NULL,
                    result_preview TEXT,
                    error TEXT,
                    conversation_id TEXT,
                    started_at INTEGER NOT NULL,
                    finished_at INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_tool_execution_started_at ON tool_execution_log(started_at DESC);
                CREATE INDEX IF NOT EXISTS idx_tool_execution_tool_name ON tool_execution_log(tool_name);
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "add_task_and_trace_to_tool_execution_log",
            sql: "
                ALTER TABLE tool_execution_log ADD COLUMN task_id TEXT;
                ALTER TABLE tool_execution_log ADD COLUMN trace_id TEXT;
                CREATE INDEX IF NOT EXISTS idx_tool_execution_task_id ON tool_execution_log(task_id);
                CREATE INDEX IF NOT EXISTS idx_tool_execution_trace_id ON tool_execution_log(trace_id);
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "create_agent_task_runtime_tables",
            sql: "
                CREATE TABLE IF NOT EXISTS agent_task (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT,
                    request TEXT NOT NULL,
                    status TEXT NOT NULL,
                    plan_json TEXT NOT NULL DEFAULT '[]',
                    trace_id TEXT NOT NULL,
                    current_step_index INTEGER,
                    result_json TEXT,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_agent_task_status_updated ON agent_task(status, updated_at);
                CREATE INDEX IF NOT EXISTS idx_agent_task_conversation ON agent_task(conversation_id, updated_at);

                CREATE TABLE IF NOT EXISTS agent_task_step (
                    id TEXT PRIMARY KEY,
                    task_id TEXT NOT NULL,
                    sequence INTEGER NOT NULL,
                    title TEXT NOT NULL,
                    tool_name TEXT,
                    args_json TEXT,
                    status TEXT NOT NULL,
                    requires_confirmation INTEGER NOT NULL DEFAULT 0,
                    idempotency_key TEXT,
                    result_json TEXT,
                    error TEXT,
                    started_at INTEGER,
                    finished_at INTEGER,
                    UNIQUE(task_id, sequence)
                );
                CREATE INDEX IF NOT EXISTS idx_agent_task_step_task_sequence ON agent_task_step(task_id, sequence);
                CREATE INDEX IF NOT EXISTS idx_agent_task_step_idempotency ON agent_task_step(idempotency_key);

                CREATE TABLE IF NOT EXISTS agent_task_attempt (
                    id TEXT PRIMARY KEY,
                    task_id TEXT NOT NULL,
                    step_id TEXT,
                    trace_id TEXT NOT NULL,
                    tool_name TEXT,
                    args_json TEXT,
                    status TEXT NOT NULL,
                    result_preview TEXT,
                    error TEXT,
                    started_at INTEGER NOT NULL,
                    finished_at INTEGER
                );
                CREATE INDEX IF NOT EXISTS idx_agent_task_attempt_task ON agent_task_attempt(task_id, started_at);
                CREATE INDEX IF NOT EXISTS idx_agent_task_attempt_trace ON agent_task_attempt(trace_id);

                CREATE TABLE IF NOT EXISTS agent_task_confirmation (
                    id TEXT PRIMARY KEY,
                    task_id TEXT NOT NULL,
                    step_id TEXT NOT NULL,
                    trace_id TEXT NOT NULL,
                    decision TEXT NOT NULL,
                    preview TEXT NOT NULL,
                    requested_at INTEGER NOT NULL,
                    decided_at INTEGER
                );
                CREATE INDEX IF NOT EXISTS idx_agent_task_confirmation_task ON agent_task_confirmation(task_id, requested_at);
                CREATE INDEX IF NOT EXISTS idx_agent_task_confirmation_pending ON agent_task_confirmation(decision, requested_at);
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 11,
            description: "create_memory_runtime_tables",
            sql: "
                CREATE TABLE IF NOT EXISTS memory_conversation (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    deleted_at INTEGER,
                    metadata_json TEXT NOT NULL DEFAULT '{}'
                );
                CREATE INDEX IF NOT EXISTS idx_memory_conversation_updated
                    ON memory_conversation(updated_at DESC);

                CREATE TABLE IF NOT EXISTS memory_runtime_migration (
                    name TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    checkpoint_json TEXT NOT NULL DEFAULT '{}',
                    started_at INTEGER,
                    completed_at INTEGER,
                    error TEXT
                );

                CREATE TABLE IF NOT EXISTS memory_message (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    sequence INTEGER NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    content_type TEXT NOT NULL DEFAULT 'text',
                    tool_call_json TEXT,
                    model TEXT,
                    provider TEXT,
                    created_at INTEGER NOT NULL,
                    deleted_at INTEGER,
                    UNIQUE(conversation_id, sequence)
                );
                CREATE INDEX IF NOT EXISTS idx_memory_message_conversation_sequence
                    ON memory_message(conversation_id, sequence);

                CREATE TABLE IF NOT EXISTS memory_summary (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    start_sequence INTEGER NOT NULL,
                    end_sequence INTEGER NOT NULL,
                    summary TEXT NOT NULL,
                    topics_json TEXT NOT NULL DEFAULT '[]',
                    created_at INTEGER NOT NULL,
                    superseded_at INTEGER
                );
                CREATE INDEX IF NOT EXISTS idx_memory_summary_conversation_end
                    ON memory_summary(conversation_id, end_sequence DESC);

                CREATE TABLE IF NOT EXISTS memory_source (
                    id TEXT PRIMARY KEY,
                    source_kind TEXT NOT NULL,
                    source_ref TEXT,
                    conversation_id TEXT,
                    message_id TEXT,
                    task_id TEXT,
                    trace_id TEXT,
                    excerpt TEXT,
                    created_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_memory_source_conversation
                    ON memory_source(conversation_id, created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_memory_source_message
                    ON memory_source(message_id);
                CREATE INDEX IF NOT EXISTS idx_memory_source_task
                    ON memory_source(task_id);

                CREATE TABLE IF NOT EXISTS memory_item (
                    id TEXT PRIMARY KEY,
                    canonical_key TEXT,
                    kind TEXT NOT NULL,
                    scope TEXT NOT NULL DEFAULT 'user',
                    status TEXT NOT NULL,
                    title TEXT NOT NULL,
                    content TEXT NOT NULL,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    confidence REAL NOT NULL,
                    importance REAL NOT NULL,
                    stability REAL NOT NULL,
                    sensitivity TEXT NOT NULL DEFAULT 'normal',
                    first_observed_at INTEGER NOT NULL,
                    last_confirmed_at INTEGER,
                    expires_at INTEGER,
                    recall_count INTEGER NOT NULL DEFAULT 0,
                    last_recalled_at INTEGER,
                    revision INTEGER NOT NULL DEFAULT 1,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    deleted_at INTEGER
                );
                CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_item_active_key
                    ON memory_item(canonical_key)
                    WHERE canonical_key IS NOT NULL AND status = 'active' AND deleted_at IS NULL;
                CREATE INDEX IF NOT EXISTS idx_memory_item_status_kind_updated
                    ON memory_item(status, kind, updated_at DESC);
                CREATE INDEX IF NOT EXISTS idx_memory_item_expires
                    ON memory_item(expires_at) WHERE expires_at IS NOT NULL;

                CREATE TABLE IF NOT EXISTS memory_item_source (
                    memory_id TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    evidence_role TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    PRIMARY KEY(memory_id, source_id)
                );
                CREATE INDEX IF NOT EXISTS idx_memory_item_source_source
                    ON memory_item_source(source_id);

                CREATE TABLE IF NOT EXISTS memory_relation (
                    id TEXT PRIMARY KEY,
                    from_memory_id TEXT NOT NULL,
                    to_memory_id TEXT NOT NULL,
                    relation TEXT NOT NULL,
                    confidence REAL NOT NULL,
                    created_at INTEGER NOT NULL,
                    resolved_at INTEGER
                );
                CREATE INDEX IF NOT EXISTS idx_memory_relation_from
                    ON memory_relation(from_memory_id, relation);
                CREATE INDEX IF NOT EXISTS idx_memory_relation_to
                    ON memory_relation(to_memory_id, relation);

                CREATE TABLE IF NOT EXISTS memory_revision (
                    id TEXT PRIMARY KEY,
                    memory_id TEXT NOT NULL,
                    revision INTEGER NOT NULL,
                    before_json TEXT,
                    after_json TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    UNIQUE(memory_id, revision)
                );
                CREATE INDEX IF NOT EXISTS idx_memory_revision_memory
                    ON memory_revision(memory_id, revision DESC);

                CREATE TABLE IF NOT EXISTS memory_extraction_run (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    start_sequence INTEGER NOT NULL,
                    end_sequence INTEGER NOT NULL,
                    trigger TEXT NOT NULL,
                    model TEXT,
                    status TEXT NOT NULL,
                    input_digest TEXT NOT NULL,
                    started_at INTEGER NOT NULL,
                    finished_at INTEGER,
                    error TEXT,
                    UNIQUE(conversation_id, start_sequence, end_sequence, input_digest)
                );
                CREATE INDEX IF NOT EXISTS idx_memory_extraction_run_conversation
                    ON memory_extraction_run(conversation_id, started_at DESC);

                CREATE TABLE IF NOT EXISTS memory_candidate (
                    id TEXT PRIMARY KEY,
                    extraction_run_id TEXT,
                    proposed_json TEXT NOT NULL,
                    decision TEXT NOT NULL,
                    decision_reason TEXT,
                    duplicate_of TEXT,
                    conflict_with_json TEXT NOT NULL DEFAULT '[]',
                    created_at INTEGER NOT NULL,
                    decided_at INTEGER,
                    decided_by TEXT
                );
                CREATE INDEX IF NOT EXISTS idx_memory_candidate_decision_created
                    ON memory_candidate(decision, created_at DESC);

                CREATE TABLE IF NOT EXISTS memory_recall_log (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT,
                    query_digest TEXT NOT NULL,
                    memory_id TEXT NOT NULL,
                    score REAL NOT NULL,
                    retrieval_reason TEXT NOT NULL,
                    injected INTEGER NOT NULL DEFAULT 0,
                    token_estimate INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_memory_recall_log_conversation
                    ON memory_recall_log(conversation_id, created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_memory_recall_log_memory
                    ON memory_recall_log(memory_id, created_at DESC);

                CREATE VIRTUAL TABLE IF NOT EXISTS memory_item_fts USING fts5(
                    memory_id UNINDEXED,
                    title,
                    content,
                    kind,
                    tokenize = 'unicode61'
                );
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 12,
            description: "retire_legacy_memory_tables",
            sql: "
                DROP TABLE IF EXISTS memory_embedding;
                DROP TABLE IF EXISTS memory_versions;
                DROP TABLE IF EXISTS user_memory;
                DROP TABLE IF EXISTS chat_history;
                DROP TABLE IF EXISTS conversation_summaries;
            ",
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations("sqlite:janet_memory.db", migrations)
                .build(),
        )
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed
                        && shortcut.to_string() == "Ctrl+Shift+J"
                    {
                        let should_show = !PET_VISIBLE.load(Ordering::SeqCst);
                        if should_show {
                            let _ = do_create_pet_window(&app);
                        } else if let Some(window) = app.get_webview_window("janet-pet") {
                            let _ = window.hide();
                            PET_VISIBLE.store(false, Ordering::SeqCst);
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            greet,
            get_os_type,
            create_pet_window,
            close_pet_window,
            hide_pet_window,
            toggle_pet_window,
            set_pet_position,
            get_pet_monitor_bounds,
            focus_main_window,
            is_pet_window_visible,
            get_agent_bridge_token,
            set_agent_workspace,
            get_agent_workspace,
            mcp_list_tools,
            mcp_call_tool,
            voice_service_status,
            ensure_voice_service,
            shutdown_voice_service,
            save_credential,
            load_credential,
            backup_memory_database,
        ])
        .setup(move |app| {
            if let Ok(shortcut) = "Ctrl+Shift+J".parse::<tauri_plugin_global_shortcut::Shortcut>() {
                let _ = app.global_shortcut().register(shortcut);
            }

            let show_pet_item = tauri::menu::MenuItem::with_id(
                app,
                "show_pet",
                "显示/隐藏桌宠",
                true,
                None::<&str>,
            )?;
            let show_main_item =
                tauri::menu::MenuItem::with_id(app, "show_main", "显示主窗口", true, None::<&str>)?;
            let settings_item = tauri::menu::MenuItem::with_id(
                app,
                "open_settings",
                "设置...",
                true,
                None::<&str>,
            )?;
            let quit_item =
                tauri::menu::MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let separator = tauri::menu::PredefinedMenuItem::separator(app)?;

            let menu = tauri::menu::Menu::with_items(
                app,
                &[
                    &show_pet_item,
                    &show_main_item,
                    &settings_item,
                    &separator,
                    &quit_item,
                ],
            )?;

            let tray_icon = app.default_window_icon().cloned();

            let mut tray_builder = tauri::tray::TrayIconBuilder::new()
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show_pet" => {
                        let _ = toggle_pet_window(app.clone());
                    }
                    "show_main" => {
                        let _ = focus_main_window(app.clone());
                    }
                    "open_settings" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                            let _ = window.emit("navigate-to-settings", ());
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        button_state: tauri::tray::MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                });

            if let Some(icon) = tray_icon {
                tray_builder = tray_builder.icon(icon);
            }

            tray_builder.build(app)?;

            init_pet_window_shadow(app);

            // 启动 agent_bridge HTTP 服务（后台线程，不阻塞）
            let agent_token = create_agent_bridge_token();
            let _ = AGENT_BRIDGE_TOKEN.set(agent_token.clone());
            agent_bridge::start_server(agent_token);

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, event| {
            if matches!(
                event,
                tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. }
            ) {
                voice_runtime::shutdown();
            }
        });
}
