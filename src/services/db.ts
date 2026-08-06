import Database from "@tauri-apps/plugin-sql";
import { isTauri } from "@tauri-apps/api/core";
import { ensureMemoryEmbedding } from "@/services/embeddingService";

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
  }
  return dbInstance;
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
export interface UserMemoryRecord {
  key: string;
  value: string;
  category: string;
  confidence?: number;
  source_type?: string;
  source_ref?: string;
  last_used_at?: number;
  access_count?: number;
  weight?: number;
  created_at: number;
  updated_at: number;
}

export async function upsertUserMemory(
  key: string,
  value: string,
  category: string,
  options?: {
    confidence?: number;
    sourceType?: string;
    sourceRef?: string;
  }
) {
  const db = await getDb();
  const now = Date.now();

  const existing = await db.select<UserMemoryRecord[]>(
    "SELECT value FROM user_memory WHERE key = $1 LIMIT 1",
    [key]
  );

  if (existing.length > 0 && existing[0].value !== value) {
    await db.execute(
      "INSERT INTO memory_versions (memory_key, old_value, new_value, changed_at) VALUES ($1, $2, $3, $4)",
      [key, existing[0].value, value, now]
    );
  }

  await db.execute(
    `INSERT INTO user_memory (key, value, category, confidence, source_type, source_ref, access_count, weight, created_at, updated_at) 
     VALUES ($1, $2, $3, $4, $5, $6, 1, 1.0, $7, $8) 
     ON CONFLICT(key) DO UPDATE SET value = $2, category = $3, confidence = $4, source_type = $5, source_ref = $6, updated_at = $8`,
    [
      key,
      value,
      category,
      options?.confidence ?? 0.8,
      options?.sourceType ?? null,
      options?.sourceRef ?? null,
      now,
      now,
    ]
  );

  ensureMemoryEmbedding(key, `${category}: ${value}`).catch(() => {});
}

/**
 * 更新记忆访问计数和权重（衰减公式）
 * weight = base * (1 - days/90) * ln(access_count + 1)
 */
export async function updateMemoryAccess(key: string) {
  const db = await getDb();
  const now = Date.now();

  // 获取当前记忆
  const rows = await db.select<UserMemoryRecord[]>(
    "SELECT * FROM user_memory WHERE key = $1 LIMIT 1",
    [key]
  );
  if (rows.length === 0) return;

  const mem = rows[0];
  const accessCount = (mem.access_count ?? 1) + 1;
  const daysSinceAccess = mem.last_used_at
    ? Math.max(0, (now - mem.last_used_at) / (1000 * 60 * 60 * 24))
    : Math.max(0, (now - Math.max(mem.created_at, mem.updated_at)) / (1000 * 60 * 60 * 24));
  const decayFactor = Math.max(0, 1 - daysSinceAccess / 90);
  const weight = Math.max(0.1, decayFactor * Math.log(accessCount + 1));

  await db.execute(
    "UPDATE user_memory SET access_count = $1, weight = $2, last_used_at = $3 WHERE key = $4",
    [accessCount, weight, now, key]
  );
}

export async function getAllUserMemories(): Promise<UserMemoryRecord[]> {
  const db = await getDb();
  return await db.select<UserMemoryRecord[]>(
    "SELECT * FROM user_memory ORDER BY updated_at DESC"
  );
}

export async function deleteUserMemory(key: string) {
  const db = await getDb();
  await db.execute("DELETE FROM user_memory WHERE key = $1", [key]);
}

export interface MemoryVersionRecord {
  id: number;
  memory_key: string;
  old_value: string;
  new_value: string;
  changed_at: number;
}

export async function getMemoryVersions(memoryKey: string, limit: number = 3): Promise<MemoryVersionRecord[]> {
  const db = await getDb();
  return await db.select<MemoryVersionRecord[]>(
    "SELECT * FROM memory_versions WHERE memory_key = $1 ORDER BY changed_at DESC LIMIT $2",
    [memoryKey, limit]
  );
}

export async function getRecentVersionChanges(limit: number = 5): Promise<MemoryVersionRecord[]> {
  const db = await getDb();
  return await db.select<MemoryVersionRecord[]>(
    "SELECT * FROM memory_versions ORDER BY changed_at DESC LIMIT $1",
    [limit]
  );
}

export async function getIdentityProfile(): Promise<IdentityProfileMemory> {
  const memories = await getAllUserMemories();
  const map = new Map(memories.map((item) => [item.key, item.value]));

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

  for (const [key, value] of entries) {
    const trimmedValue = value.trim();
    if (trimmedValue) {
      await upsertUserMemory(key, trimmedValue, "identity_profile");
    } else {
      await deleteUserMemory(key);
    }
  }
}

export async function getManagedUserMemories(): Promise<UserMemoryRecord[]> {
  const identityKeys = Object.values(IDENTITY_MEMORY_KEYS);
  const memories = await getAllUserMemories();
  return memories.filter((memory) => !identityKeys.includes(memory.key as typeof identityKeys[number]));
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
    "INSERT OR IGNORE INTO chat_history (id, conversation_id, role, content, timestamp) VALUES ($1, $2, $3, $4, $5)",
    [msg.id, msg.conversation_id, msg.role, msg.content, msg.timestamp]
  );
}

export async function getConversationMessages(conversationId: string): Promise<ChatHistoryRecord[]> {
  const db = await getDb();
  return await db.select<ChatHistoryRecord[]>(
    "SELECT * FROM chat_history WHERE conversation_id = $1 ORDER BY timestamp ASC",
    [conversationId]
  );
}

export async function getChatMessagesByDate(date: string): Promise<ChatHistoryRecord[]> {
  const db = await getDb();
  const { start, end } = getDayRange(date);
  return await db.select<ChatHistoryRecord[]>(
    "SELECT * FROM chat_history WHERE timestamp >= $1 AND timestamp <= $2 ORDER BY timestamp ASC",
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

// ================== Conversation Summaries ==================
export interface ConversationSummaryRecord {
  id: string;
  conversation_id: string;
  summary: string;
  topics: string | null;
  message_count: number;
  start_time: number;
  end_time: number;
  created_at: number;
}

export async function addConversationSummary(summary: ConversationSummaryRecord) {
  const db = await getDb();
  await db.execute(
    `INSERT INTO conversation_summaries (id, conversation_id, summary, topics, message_count, start_time, end_time, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [summary.id, summary.conversation_id, summary.summary, summary.topics, summary.message_count, summary.start_time, summary.end_time, summary.created_at]
  );
}

export async function getConversationSummaries(conversationId: string, limit: number = 5): Promise<ConversationSummaryRecord[]> {
  const db = await getDb();
  return await db.select<ConversationSummaryRecord[]>(
    "SELECT * FROM conversation_summaries WHERE conversation_id = $1 ORDER BY end_time DESC LIMIT $2",
    [conversationId, limit]
  );
}

export async function getRecentConversationSummaries(limit: number = 10): Promise<ConversationSummaryRecord[]> {
  const db = await getDb();
  return await db.select<ConversationSummaryRecord[]>(
    "SELECT * FROM conversation_summaries ORDER BY end_time DESC LIMIT $1",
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
