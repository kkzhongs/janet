use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::GlobalShortcutExt;
use tauri_plugin_sql::{Migration, MigrationKind};

static PET_VISIBLE: AtomicBool = AtomicBool::new(false);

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
        .plugin(tauri_plugin_global_shortcut::Builder::new()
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
            .build()
        )
        .invoke_handler(tauri::generate_handler![
            greet,
            get_os_type,
            create_pet_window,
            close_pet_window,
            hide_pet_window,
            toggle_pet_window,
            set_pet_position,
            focus_main_window,
            is_pet_window_visible,
        ])
        .setup(move |app| {
            if let Ok(shortcut) = "Ctrl+Shift+J".parse::<tauri_plugin_global_shortcut::Shortcut>() {
                let _ = app.global_shortcut().register(shortcut);
            }

            let show_pet_item = tauri::menu::MenuItem::with_id(
                app, "show_pet", "显示/隐藏桌宠", true, None::<&str>,
            )?;
            let show_main_item = tauri::menu::MenuItem::with_id(
                app, "show_main", "显示主窗口", true, None::<&str>,
            )?;
            let settings_item = tauri::menu::MenuItem::with_id(
                app, "open_settings", "设置...", true, None::<&str>,
            )?;
            let quit_item = tauri::menu::MenuItem::with_id(
                app, "quit", "退出", true, None::<&str>,
            )?;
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

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
