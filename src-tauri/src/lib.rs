use tauri_plugin_sql::{Migration, MigrationKind};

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
fn create_pet_window(_app: tauri::AppHandle) -> Result<(), String> {
    println!("[pet] pet window feature is temporarily disabled");
    Ok(())
}

#[tauri::command]
fn close_pet_window(_app: tauri::AppHandle) -> Result<(), String> {
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        // Migration 1: Create initial memory tables
        Migration {
            version: 1,
            description: "create_initial_memory_tables",
            sql: "
                -- 1. 事件流表 (Event Stream)
                CREATE TABLE IF NOT EXISTS event_stream (
                    id TEXT PRIMARY KEY,
                    timestamp INTEGER NOT NULL,
                    type TEXT NOT NULL,
                    content TEXT NOT NULL,
                    location TEXT,
                    mood_impact INTEGER DEFAULT 0
                );

                -- 2. 用户记忆与画像表 (User Memory)
                CREATE TABLE IF NOT EXISTS user_memory (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    category TEXT,
                    updated_at INTEGER NOT NULL
                );

                -- 3. 历史对话表 (Chat History)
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
        }
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations("sqlite:janet_memory.db", migrations)
                .build()
        )
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            get_os_type,
            create_pet_window,
            close_pet_window
        ])
        .setup(|_app| Ok(()))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
