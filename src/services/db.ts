import Database from "@tauri-apps/plugin-sql";
import { isTauri } from "@tauri-apps/api/core";

let dbInstance: Database | null = null;

/** Repairs legacy installs where task-runtime migrations were not applied. */
async function ensureTaskRuntimeSchema(db: Database): Promise<void> {
  await db.execute(`CREATE TABLE IF NOT EXISTS tool_execution_log (
    id TEXT PRIMARY KEY, tool_name TEXT NOT NULL, source TEXT NOT NULL, risk TEXT NOT NULL,
    status TEXT NOT NULL, args_json TEXT NOT NULL, result_preview TEXT, error TEXT,
    conversation_id TEXT, task_id TEXT, trace_id TEXT, started_at INTEGER NOT NULL, finished_at INTEGER NOT NULL
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_tool_execution_started_at ON tool_execution_log(started_at DESC)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_tool_execution_tool_name ON tool_execution_log(tool_name)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_tool_execution_task_id ON tool_execution_log(task_id)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_tool_execution_trace_id ON tool_execution_log(trace_id)");
  await db.execute(`CREATE TABLE IF NOT EXISTS agent_task (
    id TEXT PRIMARY KEY, conversation_id TEXT, request TEXT NOT NULL, status TEXT NOT NULL,
    plan_json TEXT NOT NULL DEFAULT '[]', trace_id TEXT NOT NULL, current_step_index INTEGER,
    result_json TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_agent_task_status_updated ON agent_task(status, updated_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_agent_task_conversation ON agent_task(conversation_id, updated_at)");
  await db.execute(`CREATE TABLE IF NOT EXISTS agent_task_step (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL, sequence INTEGER NOT NULL, title TEXT NOT NULL,
    tool_name TEXT, args_json TEXT, status TEXT NOT NULL, requires_confirmation INTEGER NOT NULL DEFAULT 0,
    idempotency_key TEXT, result_json TEXT, error TEXT, started_at INTEGER, finished_at INTEGER,
    UNIQUE(task_id, sequence)
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_agent_task_step_task_sequence ON agent_task_step(task_id, sequence)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_agent_task_step_idempotency ON agent_task_step(idempotency_key)");
  await db.execute(`CREATE TABLE IF NOT EXISTS agent_task_attempt (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL, step_id TEXT, trace_id TEXT NOT NULL, tool_name TEXT,
    args_json TEXT, status TEXT NOT NULL, result_preview TEXT, error TEXT, started_at INTEGER NOT NULL, finished_at INTEGER
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_agent_task_attempt_task ON agent_task_attempt(task_id, started_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_agent_task_attempt_trace ON agent_task_attempt(trace_id)");
  await db.execute(`CREATE TABLE IF NOT EXISTS agent_task_confirmation (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL, step_id TEXT NOT NULL, trace_id TEXT NOT NULL,
    decision TEXT NOT NULL, preview TEXT NOT NULL, requested_at INTEGER NOT NULL, decided_at INTEGER
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_agent_task_confirmation_task ON agent_task_confirmation(task_id, requested_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_agent_task_confirmation_pending ON agent_task_confirmation(decision, requested_at)");
}

let workflowRuntimeSchemaReady = false;

/** Durable workflow execution history. Workflow definitions remain in the local store for now. */
async function ensureWorkflowRuntimeSchema(db: Database): Promise<void> {
  if (workflowRuntimeSchemaReady) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS workflow_run (
      id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL, workflow_name TEXT NOT NULL,
      workflow_snapshot_json TEXT NOT NULL, trace_id TEXT NOT NULL, status TEXT NOT NULL,
      current_node_id TEXT, context_json TEXT NOT NULL DEFAULT '{}', confirmation_task_id TEXT,
      error TEXT, started_at INTEGER NOT NULL, finished_at INTEGER, updated_at INTEGER NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS idx_workflow_run_workflow_started ON workflow_run(workflow_id, started_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_workflow_run_status_updated ON workflow_run(status, updated_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_workflow_run_trace ON workflow_run(trace_id)",
    `CREATE TABLE IF NOT EXISTS workflow_run_step (
      id TEXT PRIMARY KEY, run_id TEXT NOT NULL, node_id TEXT NOT NULL, sequence INTEGER NOT NULL,
      label TEXT NOT NULL, status TEXT NOT NULL, detail TEXT NOT NULL, output_json TEXT,
      started_at INTEGER NOT NULL, finished_at INTEGER NOT NULL, UNIQUE(run_id, sequence)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_workflow_run_step_run_sequence ON workflow_run_step(run_id, sequence)",
  ];
  for (const statement of statements) await db.execute(statement);
  workflowRuntimeSchemaReady = true;
}

let skillRuntimeSchemaReady = false;

/** Durable audit trail for explicit Skill invocations from chat. */
async function ensureSkillRuntimeSchema(db: Database): Promise<void> {
  if (skillRuntimeSchemaReady) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS skill_run (
      id TEXT PRIMARY KEY, skill_id TEXT NOT NULL, skill_name TEXT NOT NULL, skill_version TEXT NOT NULL,
      conversation_id TEXT, trace_id TEXT NOT NULL, request TEXT NOT NULL, allowed_tools_json TEXT NOT NULL,
      status TEXT NOT NULL, result_preview TEXT, validation_error TEXT, started_at INTEGER NOT NULL, finished_at INTEGER
    )`,
    "CREATE INDEX IF NOT EXISTS idx_skill_run_skill_started ON skill_run(skill_id, started_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_skill_run_conversation_started ON skill_run(conversation_id, started_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_skill_run_trace ON skill_run(trace_id)",
  ];
  for (const statement of statements) await db.execute(statement);
  skillRuntimeSchemaReady = true;
}

let pluginRuntimeSchemaReady = false;

/** Plugin packages are untrusted declarations until the user explicitly installs/enables them. */
async function ensurePluginRuntimeSchema(db: Database): Promise<void> {
  if (pluginRuntimeSchemaReady) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS plugin_package (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, version TEXT NOT NULL, manifest_kind TEXT NOT NULL,
      source_path TEXT NOT NULL, status TEXT NOT NULL, manifest_json TEXT NOT NULL,
      installed_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS plugin_audit_log (
      id TEXT PRIMARY KEY, plugin_id TEXT NOT NULL, action TEXT NOT NULL, detail_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS idx_plugin_audit_plugin_created ON plugin_audit_log(plugin_id, created_at DESC)",
  ];
  for (const statement of statements) await db.execute(statement);
  pluginRuntimeSchemaReady = true;
}

let memoryRuntimeSchemaReady = false;

/**
 * Older installations can have a migration ledger ahead of their actual schema.
 * Keep this idempotent guard beside the existing task-runtime compatibility repair.
 */
async function ensureMemoryRuntimeSchema(db: Database): Promise<void> {
  if (memoryRuntimeSchemaReady) return;
  const statements = [
    "CREATE TABLE IF NOT EXISTS memory_conversation (id TEXT PRIMARY KEY, title TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, metadata_json TEXT NOT NULL DEFAULT '{}')",
    "CREATE INDEX IF NOT EXISTS idx_memory_conversation_updated ON memory_conversation(updated_at DESC)",
    "CREATE TABLE IF NOT EXISTS memory_runtime_migration (name TEXT PRIMARY KEY, status TEXT NOT NULL, checkpoint_json TEXT NOT NULL DEFAULT '{}', started_at INTEGER, completed_at INTEGER, error TEXT)",
    "CREATE TABLE IF NOT EXISTS memory_message (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, sequence INTEGER NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, content_type TEXT NOT NULL DEFAULT 'text', tool_call_json TEXT, model TEXT, provider TEXT, created_at INTEGER NOT NULL, deleted_at INTEGER, UNIQUE(conversation_id, sequence))",
    "CREATE INDEX IF NOT EXISTS idx_memory_message_conversation_sequence ON memory_message(conversation_id, sequence)",
    "CREATE TABLE IF NOT EXISTS memory_summary (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, start_sequence INTEGER NOT NULL, end_sequence INTEGER NOT NULL, summary TEXT NOT NULL, topics_json TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, superseded_at INTEGER)",
    "CREATE INDEX IF NOT EXISTS idx_memory_summary_conversation_end ON memory_summary(conversation_id, end_sequence DESC)",
    "CREATE TABLE IF NOT EXISTS memory_source (id TEXT PRIMARY KEY, source_kind TEXT NOT NULL, source_ref TEXT, conversation_id TEXT, message_id TEXT, task_id TEXT, trace_id TEXT, excerpt TEXT, created_at INTEGER NOT NULL)",
    "CREATE INDEX IF NOT EXISTS idx_memory_source_conversation ON memory_source(conversation_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_memory_source_message ON memory_source(message_id)",
    "CREATE INDEX IF NOT EXISTS idx_memory_source_task ON memory_source(task_id)",
    "CREATE TABLE IF NOT EXISTS memory_item (id TEXT PRIMARY KEY, canonical_key TEXT, kind TEXT NOT NULL, scope TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL, metadata_json TEXT NOT NULL DEFAULT '{}', confidence REAL NOT NULL, importance REAL NOT NULL, stability REAL NOT NULL, sensitivity TEXT NOT NULL DEFAULT 'normal', first_observed_at INTEGER NOT NULL, last_confirmed_at INTEGER, expires_at INTEGER, recall_count INTEGER NOT NULL DEFAULT 0, last_recalled_at INTEGER, revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_item_active_key ON memory_item(canonical_key) WHERE canonical_key IS NOT NULL AND status = 'active' AND deleted_at IS NULL",
    "CREATE INDEX IF NOT EXISTS idx_memory_item_status_kind_updated ON memory_item(status, kind, updated_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_memory_item_expires ON memory_item(expires_at) WHERE expires_at IS NOT NULL",
    "CREATE TABLE IF NOT EXISTS memory_item_source (memory_id TEXT NOT NULL, source_id TEXT NOT NULL, evidence_role TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(memory_id, source_id))",
    "CREATE INDEX IF NOT EXISTS idx_memory_item_source_source ON memory_item_source(source_id)",
    "CREATE TABLE IF NOT EXISTS memory_relation (id TEXT PRIMARY KEY, from_memory_id TEXT NOT NULL, to_memory_id TEXT NOT NULL, relation TEXT NOT NULL, confidence REAL NOT NULL, created_at INTEGER NOT NULL, resolved_at INTEGER)",
    "CREATE INDEX IF NOT EXISTS idx_memory_relation_from ON memory_relation(from_memory_id, relation)",
    "CREATE INDEX IF NOT EXISTS idx_memory_relation_to ON memory_relation(to_memory_id, relation)",
    "CREATE TABLE IF NOT EXISTS memory_revision (id TEXT PRIMARY KEY, memory_id TEXT NOT NULL, revision INTEGER NOT NULL, before_json TEXT, after_json TEXT NOT NULL, reason TEXT NOT NULL, actor TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(memory_id, revision))",
    "CREATE INDEX IF NOT EXISTS idx_memory_revision_memory ON memory_revision(memory_id, revision DESC)",
    "CREATE TABLE IF NOT EXISTS memory_extraction_run (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, start_sequence INTEGER NOT NULL, end_sequence INTEGER NOT NULL, trigger TEXT NOT NULL, model TEXT, status TEXT NOT NULL, input_digest TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER, error TEXT, UNIQUE(conversation_id, start_sequence, end_sequence, input_digest))",
    "CREATE INDEX IF NOT EXISTS idx_memory_extraction_run_conversation ON memory_extraction_run(conversation_id, started_at DESC)",
    "CREATE TABLE IF NOT EXISTS memory_candidate (id TEXT PRIMARY KEY, extraction_run_id TEXT, proposed_json TEXT NOT NULL, decision TEXT NOT NULL, decision_reason TEXT, duplicate_of TEXT, conflict_with_json TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, decided_at INTEGER, decided_by TEXT)",
    "CREATE INDEX IF NOT EXISTS idx_memory_candidate_decision_created ON memory_candidate(decision, created_at DESC)",
    "CREATE TABLE IF NOT EXISTS memory_recall_log (id TEXT PRIMARY KEY, conversation_id TEXT, query_digest TEXT NOT NULL, memory_id TEXT NOT NULL, score REAL NOT NULL, retrieval_reason TEXT NOT NULL, injected INTEGER NOT NULL DEFAULT 0, token_estimate INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)",
    "CREATE INDEX IF NOT EXISTS idx_memory_recall_log_conversation ON memory_recall_log(conversation_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_memory_recall_log_memory ON memory_recall_log(memory_id, created_at DESC)",
    // Hermes-compatible built-in memory: two small, curated documents that
    // are frozen when a conversation starts. The structured memory tables
    // remain the source of truth and are never discarded by this layer.
    "CREATE TABLE IF NOT EXISTS memory_builtin_document (document_key TEXT PRIMARY KEY, content TEXT NOT NULL DEFAULT '', char_limit INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS memory_builtin_snapshot (conversation_id TEXT PRIMARY KEY, user_content TEXT NOT NULL DEFAULT '', agent_content TEXT NOT NULL DEFAULT '', user_revision INTEGER NOT NULL, agent_revision INTEGER NOT NULL, created_at INTEGER NOT NULL)",
    "CREATE INDEX IF NOT EXISTS idx_memory_builtin_snapshot_created ON memory_builtin_snapshot(created_at DESC)",
  ];
  for (const statement of statements) await db.execute(statement);
  try {
    await db.execute("CREATE VIRTUAL TABLE IF NOT EXISTS memory_item_fts USING fts5(memory_id UNINDEXED, title, content, kind, tokenize = 'unicode61')");
    await db.execute("INSERT INTO memory_item_fts (memory_id, title, content, kind) SELECT id, title, content, kind FROM memory_item WHERE deleted_at IS NULL AND id NOT IN (SELECT memory_id FROM memory_item_fts)");
    await db.execute("CREATE VIRTUAL TABLE IF NOT EXISTS memory_message_fts USING fts5(message_id UNINDEXED, conversation_id UNINDEXED, content, tokenize = 'unicode61')");
    await db.execute("INSERT INTO memory_message_fts (message_id, conversation_id, content) SELECT id, conversation_id, content FROM memory_message WHERE deleted_at IS NULL AND id NOT IN (SELECT message_id FROM memory_message_fts)");
  } catch (error) {
    console.warn("[MemoryRuntime] SQLite FTS5 is unavailable; recall will remain disabled until it is repaired.", error);
  }
  const now = Date.now();
  await db.execute(
    "INSERT OR IGNORE INTO memory_builtin_document (document_key, content, char_limit, revision, updated_at) VALUES ('USER.md', '', 1375, 1, $1)",
    [now],
  );
  await db.execute(
    "INSERT OR IGNORE INTO memory_builtin_document (document_key, content, char_limit, revision, updated_at) VALUES ('MEMORY.md', '', 2200, 1, $1)",
    [now],
  );
  memoryRuntimeSchemaReady = true;
}

export interface IdentityProfileMemory {
  name: string;
  identity: string;
  workStyle: string;
  writingStyle: string;
  customInstructions: string;
}

export const IDENTITY_MEMORY_KEYS = {
  name: "identity.name",
  identity: "identity.identity",
  workStyle: "identity.workStyle",
  writingStyle: "identity.writingStyle",
  customInstructions: "identity.customInstructions",
} as const;

export async function getDb(): Promise<Database> {
  // 如果不在 Tauri 环境中运行（比如直接在浏览器打开），则拦截以防崩溃
  if (!isTauri()) {
    console.warn("未检测到 Tauri 环境，数据库功能已禁用。");
    // 返回一个 Dummy 的数据库对象，防止应用崩溃
    return {
      execute: async () => ({ lastInsertId: 0, rowsAffected: 0 }),
      select: async () => [],
      close: async () => {},
    } as unknown as Database;
  }

  if (!dbInstance) {
    // 这里会自动连接并执行我们在 Rust 端定义的 Migration（建表）
    dbInstance = await Database.load("sqlite:janet_memory.db");
  await ensureTaskRuntimeSchema(dbInstance);
  await ensureWorkflowRuntimeSchema(dbInstance);
  await ensureSkillRuntimeSchema(dbInstance);
  await ensurePluginRuntimeSchema(dbInstance);
  await ensureMemoryRuntimeSchema(dbInstance);
  }
  return dbInstance;
}

/** Releases the SQLite handle before a file-level backup is requested from Rust. */
export async function closeDb(): Promise<void> {
  if (!dbInstance) return;
  await dbInstance.close();
  dbInstance = null;
}

// ================== Event Stream ==================
export interface EventStreamRecord {
  id: string;
  timestamp: number;
  type: string; // 'chat', 'routine', 'system'
  content: string;
  location: string | null;
  mood_impact: number;
}

export async function addEvent(event: EventStreamRecord) {
  const db = await getDb();
  await db.execute(
    "INSERT INTO event_stream (id, timestamp, type, content, location, mood_impact) VALUES ($1, $2, $3, $4, $5, $6)",
    [event.id, event.timestamp, event.type, event.content, event.location, event.mood_impact]
  );
}

export async function getRecentEvents(limit: number = 20): Promise<EventStreamRecord[]> {
  const db = await getDb();
  return await db.select<EventStreamRecord[]>(
    "SELECT * FROM event_stream ORDER BY timestamp DESC LIMIT $1",
    [limit]
  );
}

function getDayRange(date: string) {
  const start = new Date(`${date}T00:00:00`).getTime();
  const end = new Date(`${date}T23:59:59.999`).getTime();
  return { start, end };
}

export async function getEventsByDate(date: string): Promise<EventStreamRecord[]> {
  const db = await getDb();
  const { start, end } = getDayRange(date);
  return await db.select<EventStreamRecord[]>(
    "SELECT * FROM event_stream WHERE timestamp >= $1 AND timestamp <= $2 ORDER BY timestamp ASC",
    [start, end]
  );
}

export async function getDistinctEventDates(limit: number = 30): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select<Array<{ date: string }>>(
    "SELECT DISTINCT strftime('%Y-%m-%d', timestamp / 1000, 'unixepoch', 'localtime') AS date FROM event_stream ORDER BY date DESC LIMIT $1",
    [limit]
  );
  return rows.map((row) => row.date).filter(Boolean);
}

// ================== User Memory ==================
/**
 * 更新记忆访问计数和权重（衰减公式）
 * weight = base * (1 - days/90) * ln(access_count + 1)
 */
export async function getIdentityProfile(): Promise<IdentityProfileMemory> {
  const db = await getDb();
  const keys = Object.values(IDENTITY_MEMORY_KEYS);
  const rows = await db.select<Array<{ canonical_key: string; content: string }>>(
    `SELECT canonical_key, content FROM memory_item WHERE status = 'active' AND deleted_at IS NULL
     AND canonical_key IN ($1, $2, $3, $4, $5)`,
    keys.map((key) => `user.profile:${key}`),
  );
  const map = new Map(rows.map((item) => [item.canonical_key.replace("user.profile:", ""), item.content]));

  return {
    name: map.get(IDENTITY_MEMORY_KEYS.name) || "",
    identity: map.get(IDENTITY_MEMORY_KEYS.identity) || "",
    workStyle: map.get(IDENTITY_MEMORY_KEYS.workStyle) || "",
    writingStyle: map.get(IDENTITY_MEMORY_KEYS.writingStyle) || "",
    customInstructions: map.get(IDENTITY_MEMORY_KEYS.customInstructions) || "",
  };
}

export async function saveIdentityProfile(profile: IdentityProfileMemory) {
  const entries: Array<[string, string]> = [
    [IDENTITY_MEMORY_KEYS.name, profile.name],
    [IDENTITY_MEMORY_KEYS.identity, profile.identity],
    [IDENTITY_MEMORY_KEYS.workStyle, profile.workStyle],
    [IDENTITY_MEMORY_KEYS.writingStyle, profile.writingStyle],
    [IDENTITY_MEMORY_KEYS.customInstructions, profile.customInstructions],
  ];

  const db = await getDb();
  for (const [key, value] of entries) {
    const trimmedValue = value.trim();
    const canonicalKey = `user.profile:${key}`;
    const now = Date.now();
    const existing = await db.select<Array<{ id: string; revision: number; content: string }>>(
      "SELECT id, revision, content FROM memory_item WHERE canonical_key = $1 AND status = 'active' AND deleted_at IS NULL LIMIT 1",
      [canonicalKey],
    );
    if (trimmedValue) {
      if (existing[0]) {
        const nextRevision = existing[0].revision + 1;
        await db.execute("UPDATE memory_item SET content = $1, revision = $2, updated_at = $3, last_confirmed_at = $3 WHERE id = $4", [trimmedValue, nextRevision, now, existing[0].id]);
        await db.execute("INSERT INTO memory_revision (id, memory_id, revision, before_json, after_json, reason, actor, created_at) VALUES ($1,$2,$3,$4,$5,'Identity profile edited','user',$6)", [`memory-revision-${now}-${crypto.randomUUID()}`, existing[0].id, nextRevision, JSON.stringify({ content: existing[0].content }), JSON.stringify({ content: trimmedValue }), now]);
      } else {
        const id = `identity-memory-${now}-${crypto.randomUUID()}`;
        await db.execute(`INSERT INTO memory_item (id, canonical_key, kind, scope, status, title, content, metadata_json, confidence, importance, stability, sensitivity, first_observed_at, last_confirmed_at, recall_count, revision, created_at, updated_at) VALUES ($1,$2,'user_profile','user','active',$3,$4,'{}',1,1,1,'normal',$5,$5,0,1,$5,$5)`, [id, canonicalKey, key, trimmedValue, now]);
        await db.execute("INSERT INTO memory_revision (id, memory_id, revision, before_json, after_json, reason, actor, created_at) VALUES ($1,$2,1,NULL,$3,'Identity profile created','user',$4)", [`memory-revision-${now}-${crypto.randomUUID()}`, id, JSON.stringify({ content: trimmedValue }), now]);
      }
    } else if (existing[0]) {
      await db.execute("UPDATE memory_item SET status = 'forgotten', deleted_at = $1, updated_at = $1 WHERE id = $2", [now, existing[0].id]);
    }
  }
}

// ================== Chat History ==================
export interface ChatHistoryRecord {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  timestamp: number;
}

export async function addChatMessage(msg: ChatHistoryRecord) {
  const db = await getDb();
  await db.execute(
    `INSERT OR IGNORE INTO memory_conversation (id, title, created_at, updated_at, deleted_at, metadata_json)
     VALUES ($1, 'Conversation archive', $2, $2, NULL, '{}')`,
    [msg.conversation_id, msg.timestamp]
  );
  await db.execute(
    `INSERT OR IGNORE INTO memory_message
      (id, conversation_id, sequence, role, content, content_type, tool_call_json, model, provider, created_at, deleted_at)
     VALUES ($1, $2, (SELECT COUNT(*) FROM memory_message WHERE conversation_id = $2), $3, $4, 'text', NULL, NULL, NULL, $5, NULL)`,
    [`legacy-compatible:${msg.id}`, msg.conversation_id, msg.role, msg.content, msg.timestamp]
  );
  await db.execute(
    "UPDATE memory_conversation SET updated_at = $1 WHERE id = $2",
    [msg.timestamp, msg.conversation_id],
  );
  try {
    await db.execute(
      "INSERT INTO memory_message_fts (message_id, conversation_id, content) VALUES ($1, $2, $3)",
      [`legacy-compatible:${msg.id}`, msg.conversation_id, msg.content],
    );
  } catch (error) {
    console.warn("[MemoryRuntime] Conversation FTS index update skipped", error);
  }
}

export async function getConversationMessages(conversationId: string): Promise<ChatHistoryRecord[]> {
  const db = await getDb();
  return await db.select<ChatHistoryRecord[]>(
    "SELECT id, conversation_id, role, content, created_at AS timestamp FROM memory_message WHERE conversation_id = $1 AND deleted_at IS NULL ORDER BY sequence ASC",
    [conversationId]
  );
}

export async function getChatMessagesByDate(date: string): Promise<ChatHistoryRecord[]> {
  const db = await getDb();
  const { start, end } = getDayRange(date);
  return await db.select<ChatHistoryRecord[]>(
    "SELECT id, conversation_id, role, content, created_at AS timestamp FROM memory_message WHERE created_at >= $1 AND created_at <= $2 AND deleted_at IS NULL ORDER BY created_at ASC",
    [start, end]
  );
}

// ================== Diary Entries ==================
export interface DiaryEntryRecord {
  id: string;
  date: string;
  title: string;
  summary: string | null;
  content: string;
  mood_score: number;
  source_event_count: number;
  generated_at: number;
  updated_at: number;
}

export async function upsertDiaryEntry(entry: DiaryEntryRecord) {
  const db = await getDb();
  await db.execute(
    `INSERT INTO diary_entries (id, date, title, summary, content, mood_score, source_event_count, generated_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT(date) DO UPDATE SET
       title = $3,
       summary = $4,
       content = $5,
       mood_score = $6,
       source_event_count = $7,
       updated_at = $9`,
    [
      entry.id,
      entry.date,
      entry.title,
      entry.summary,
      entry.content,
      entry.mood_score,
      entry.source_event_count,
      entry.generated_at,
      entry.updated_at,
    ]
  );
}

export async function getDiaryEntryByDate(date: string): Promise<DiaryEntryRecord | null> {
  const db = await getDb();
  const rows = await db.select<DiaryEntryRecord[]>(
    "SELECT * FROM diary_entries WHERE date = $1 LIMIT 1",
    [date]
  );
  return rows[0] || null;
}

export async function getRecentDiaryEntries(limit: number = 30): Promise<DiaryEntryRecord[]> {
  const db = await getDb();
  return await db.select<DiaryEntryRecord[]>(
    "SELECT * FROM diary_entries ORDER BY date DESC LIMIT $1",
    [limit]
  );
}

// ================== Tool Execution Log ==================
export interface ToolExecutionLogRecord {
  id: string;
  tool_name: string;
  source: string;
  risk: string;
  status: string;
  args_json: string;
  result_preview: string | null;
  error: string | null;
  conversation_id: string | null;
  task_id: string | null;
  trace_id: string;
  started_at: number;
  finished_at: number;
}

export async function addToolExecutionLog(log: ToolExecutionLogRecord): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO tool_execution_log
      (id, tool_name, source, risk, status, args_json, result_preview, error, conversation_id, task_id, trace_id, started_at, finished_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      log.id,
      log.tool_name,
      log.source,
      log.risk,
      log.status,
      log.args_json,
      log.result_preview,
      log.error,
      log.conversation_id,
      log.task_id,
      log.trace_id,
      log.started_at,
      log.finished_at,
    ]
  );
}

export async function getRecentToolExecutionLogs(limit: number = 50): Promise<ToolExecutionLogRecord[]> {
  const db = await getDb();
  return await db.select<ToolExecutionLogRecord[]>(
    "SELECT * FROM tool_execution_log ORDER BY started_at DESC LIMIT $1",
    [limit]
  );
}
