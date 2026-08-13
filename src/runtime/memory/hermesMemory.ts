import { getDb } from "@/services/db";

/** Mirrors Hermes Agent's built-in memory budgets. */
export const HERMES_MEMORY_LIMITS = {
  user: 1375,
  agent: 2200,
} as const;

type BuiltinDocumentKey = "USER.md" | "MEMORY.md";

export interface BuiltinMemoryDocument {
  key: BuiltinDocumentKey;
  content: string;
  charLimit: number;
  revision: number;
  updatedAt: number;
}

export interface BuiltinMemorySnapshot {
  conversationId: string;
  userContent: string;
  agentContent: string;
  userRevision: number;
  agentRevision: number;
  createdAt: number;
}

type MemoryRow = {
  id: string;
  canonical_key: string | null;
  kind: string;
  title: string;
  content: string;
  importance: number;
  stability: number;
  updated_at: number;
};

type DocumentRow = {
  document_key: BuiltinDocumentKey;
  content: string;
  char_limit: number;
  revision: number;
  updated_at: number;
};

type SnapshotRow = {
  conversation_id: string;
  user_content: string;
  agent_content: string;
  user_revision: number;
  agent_revision: number;
  created_at: number;
};

function toDocument(row: DocumentRow): BuiltinMemoryDocument {
  return {
    key: row.document_key,
    content: row.content,
    charLimit: row.char_limit,
    revision: row.revision,
    updatedAt: row.updated_at,
  };
}

function toSnapshot(row: SnapshotRow): BuiltinMemorySnapshot {
  return {
    conversationId: row.conversation_id,
    userContent: row.user_content,
    agentContent: row.agent_content,
    userRevision: row.user_revision,
    agentRevision: row.agent_revision,
    createdAt: row.created_at,
  };
}

function compactEntry(row: MemoryRow): string {
  const heading = row.title.trim() || row.canonical_key || row.kind;
  return `${heading}: ${row.content.trim()}`.replace(/\s+/g, " ");
}

/** Keeps whole entries where possible so no document contains a misleading fragment. */
function fitEntries(rows: MemoryRow[], charLimit: number): string {
  const entries: string[] = [];
  let used = 0;
  for (const row of rows) {
    const entry = compactEntry(row);
    if (!entry) continue;
    const separatorCost = entries.length === 0 ? 0 : 3; // "\n§\n"
    if (used + separatorCost + entry.length > charLimit) continue;
    entries.push(entry);
    used += separatorCost + entry.length;
  }
  return entries.join("\n§\n");
}

async function getDocument(key: BuiltinDocumentKey): Promise<BuiltinMemoryDocument> {
  const db = await getDb();
  const rows = await db.select<DocumentRow[]>(
    "SELECT * FROM memory_builtin_document WHERE document_key = $1 LIMIT 1",
    [key],
  );
  if (!rows[0]) throw new Error(`Built-in memory document ${key} is missing`);
  return toDocument(rows[0]);
}

async function writeDocument(key: BuiltinDocumentKey, content: string): Promise<BuiltinMemoryDocument> {
  const existing = await getDocument(key);
  if (existing.content === content) return existing;
  const now = Date.now();
  const nextRevision = existing.revision + 1;
  const db = await getDb();
  await db.execute(
    "UPDATE memory_builtin_document SET content = $1, revision = $2, updated_at = $3 WHERE document_key = $4",
    [content, nextRevision, now, key],
  );
  return { ...existing, content, revision: nextRevision, updatedAt: now };
}

/**
 * Builds the two Hermes-equivalent built-in documents from Janet's structured
 * store. The structured records stay intact even if they do not fit a prompt.
 */
export async function rebuildBuiltinMemoryDocuments(): Promise<{
  user: BuiltinMemoryDocument;
  agent: BuiltinMemoryDocument;
}> {
  const db = await getDb();
  const rows = await db.select<MemoryRow[]>(
    `SELECT id, canonical_key, kind, title, content, importance, stability, updated_at
       FROM memory_item
      WHERE status = 'active' AND deleted_at IS NULL AND sensitivity = 'normal'
      ORDER BY importance DESC, stability DESC, updated_at DESC`,
  );
  const userRows = rows.filter((row) =>
    ["user_profile", "preference", "habit", "relationship"].includes(row.kind),
  );
  const agentRows = rows.filter((row) =>
    ["project_fact", "environment_fact", "task_learning", "procedure_hint"].includes(row.kind),
  );
  const user = await writeDocument("USER.md", fitEntries(userRows, HERMES_MEMORY_LIMITS.user));
  const agent = await writeDocument("MEMORY.md", fitEntries(agentRows, HERMES_MEMORY_LIMITS.agent));
  return { user, agent };
}

/** Creates one immutable snapshot per conversation, matching Hermes session-start semantics. */
export async function getOrCreateBuiltinMemorySnapshot(conversationId: string): Promise<BuiltinMemorySnapshot> {
  const db = await getDb();
  const existing = await db.select<SnapshotRow[]>(
    "SELECT * FROM memory_builtin_snapshot WHERE conversation_id = $1 LIMIT 1",
    [conversationId],
  );
  if (existing[0]) return toSnapshot(existing[0]);

  // Migration seeds empty documents once from Janet's old structured store.
  // Afterwards the documents are authoritative, just like Hermes MEMORY.md
  // and USER.md; never regenerate them at session start.
  let { user, agent } = await getBuiltinMemoryDocuments();
  if (!user.content && !agent.content) {
    ({ user, agent } = await rebuildBuiltinMemoryDocuments());
  }
  const createdAt = Date.now();
  await db.execute(
    `INSERT INTO memory_builtin_snapshot
       (conversation_id, user_content, agent_content, user_revision, agent_revision, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [conversationId, user.content, agent.content, user.revision, agent.revision, createdAt],
  );
  return {
    conversationId,
    userContent: user.content,
    agentContent: agent.content,
    userRevision: user.revision,
    agentRevision: agent.revision,
    createdAt,
  };
}

/** Live document state is used by the memory tool after a write. It is not
 * retroactively injected into an already-started conversation. */
export async function getBuiltinMemoryDocuments(): Promise<{
  user: BuiltinMemoryDocument;
  agent: BuiltinMemoryDocument;
}> {
  const [user, agent] = await Promise.all([getDocument("USER.md"), getDocument("MEMORY.md")]);
  return { user, agent };
}

export async function replaceBuiltinMemoryDocument(
  key: BuiltinDocumentKey,
  content: string,
): Promise<BuiltinMemoryDocument> {
  const existing = await getDocument(key);
  const normalized = content.trim();
  if (normalized.length > existing.charLimit) {
    throw new Error(`${key} exceeds its ${existing.charLimit}-character limit`);
  }
  return writeDocument(key, normalized);
}

export async function appendBuiltinMemoryEntry(key: BuiltinDocumentKey, entry: string): Promise<BuiltinMemoryDocument> {
  const existing = await getDocument(key);
  const normalized = entry.trim().replace(/\s+/g, " ");
  if (!normalized) throw new Error("Memory entry cannot be empty");
  if (existing.content.split("\n§\n").includes(normalized)) return existing;
  const next = existing.content ? `${existing.content}\n§\n${normalized}` : normalized;
  if (next.length > existing.charLimit) {
    throw new Error(`${key} is full; consolidate or replace an old entry before adding another`);
  }
  return writeDocument(key, next);
}

export async function removeBuiltinMemoryEntry(key: BuiltinDocumentKey, entry: string): Promise<BuiltinMemoryDocument> {
  const existing = await getDocument(key);
  const normalized = entry.trim().replace(/\s+/g, " ");
  const entries = existing.content.split("\n§\n").filter(Boolean);
  const nextEntries = entries.filter((item) => item !== normalized);
  if (nextEntries.length === entries.length) throw new Error("Memory entry was not found");
  return writeDocument(key, nextEntries.join("\n§\n"));
}

export function buildBuiltinMemoryPrompt(snapshot: BuiltinMemorySnapshot): string {
  const sections: string[] = [];
  if (snapshot.agentContent) {
    sections.push(`MEMORY (Janet 工作记忆) [${snapshot.agentContent.length}/${HERMES_MEMORY_LIMITS.agent} 字符]\n${snapshot.agentContent}`);
  }
  if (snapshot.userContent) {
    sections.push(`USER PROFILE (用户档案) [${snapshot.userContent.length}/${HERMES_MEMORY_LIMITS.user} 字符]\n${snapshot.userContent}`);
  }
  if (sections.length === 0) return "";
  return `以下是本次会话开始时冻结的长期记忆。它们可能在本次会话中更新，但本轮不应假定更新已经生效：\n${sections.join("\n\n")}`;
}
