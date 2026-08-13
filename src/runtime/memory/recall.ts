import { getDb } from "@/services/db";

export interface RecalledMemory { id: string; key: string; value: string; category: string; score: number; }
export interface RecalledConversationMessage {
  id: string;
  conversationId: string;
  conversationTitle: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
  score: number;
}
const PROMPT_MEMORY_CHAR_BUDGET = 2200;

function ftsQuery(query: string) {
  return query.trim().split(/\s+/).filter(Boolean).map((word) => `"${word.replace(/"/g, "")}"`).join(" OR ");
}

export async function recallForPrompt(conversationId: string, query: string, limit = 8): Promise<RecalledMemory[]> {
  if (!query.trim()) return [];
  const db = await getDb();
  let rows: Array<{ id: string; canonical_key: string | null; title: string; content: string; kind: string; score: number }> = [];
  try {
    rows = await db.select(
      `SELECT item.id, item.canonical_key, item.title, item.content, item.kind, bm25(memory_item_fts) AS score
       FROM memory_item_fts JOIN memory_item item ON item.id = memory_item_fts.memory_id
       WHERE memory_item_fts MATCH $1 AND item.status = 'active' AND item.deleted_at IS NULL AND item.sensitivity = 'normal'
       ORDER BY score LIMIT $2`, [ftsQuery(query), limit],
    );
  } catch {
    rows = await db.select(
      `SELECT id, canonical_key, title, content, kind, 0.0 AS score FROM memory_item
       WHERE status = 'active' AND deleted_at IS NULL AND sensitivity = 'normal' AND (title LIKE $1 OR content LIKE $1)
       ORDER BY importance DESC, updated_at DESC LIMIT $2`, [`%${query.slice(0, 80)}%`, limit],
    );
  }
  let used = 0;
  const result: RecalledMemory[] = [];
  for (const row of rows) {
    const length = row.title.length + row.content.length + 20;
    if (used + length > PROMPT_MEMORY_CHAR_BUDGET) continue;
    used += length;
    result.push({ id: row.id, key: row.canonical_key || row.title, value: row.content, category: row.kind, score: row.score });
    await db.execute("UPDATE memory_item SET recall_count = recall_count + 1, last_recalled_at = $1 WHERE id = $2", [Date.now(), row.id]);
    await db.execute("INSERT INTO memory_recall_log (id, conversation_id, query_digest, memory_id, score, retrieval_reason, injected, token_estimate, created_at) VALUES ($1,$2,$3,$4,$5,'local_fts',1,$6,$7)", [`recall-${Date.now()}-${crypto.randomUUID()}`, conversationId, query.slice(0, 120), row.id, row.score, Math.ceil(length / 4), Date.now()]);
  }
  return result;
}

/**
 * Hermes-style session search: historical messages are never injected by
 * default. A caller must explicitly ask for a focused local FTS lookup.
 */
export async function searchArchivedConversations(query: string, limit = 8): Promise<RecalledConversationMessage[]> {
  if (!query.trim()) return [];
  const db = await getDb();
  try {
    const rows = await db.select<Array<{
      id: string; conversation_id: string; conversation_title: string; role: "user" | "assistant" | "system";
      content: string; created_at: number; score: number;
    }>>(
      `SELECT message.id, message.conversation_id, conversation.title AS conversation_title,
              message.role, message.content, message.created_at, bm25(memory_message_fts) AS score
         FROM memory_message_fts
         JOIN memory_message message ON message.id = memory_message_fts.message_id
         JOIN memory_conversation conversation ON conversation.id = message.conversation_id
        WHERE memory_message_fts MATCH $1
          AND message.deleted_at IS NULL AND conversation.deleted_at IS NULL
        ORDER BY score
        LIMIT $2`,
      [ftsQuery(query), Math.min(Math.max(limit, 1), 20)],
    );
    return rows.map((row) => ({
      id: row.id,
      conversationId: row.conversation_id,
      conversationTitle: row.conversation_title,
      role: row.role,
      content: row.content,
      createdAt: row.created_at,
      score: row.score,
    }));
  } catch {
    const rows = await db.select<Array<{
      id: string; conversation_id: string; conversation_title: string; role: "user" | "assistant" | "system";
      content: string; created_at: number;
    }>>(
      `SELECT message.id, message.conversation_id, conversation.title AS conversation_title,
              message.role, message.content, message.created_at
         FROM memory_message message
         JOIN memory_conversation conversation ON conversation.id = message.conversation_id
        WHERE message.deleted_at IS NULL AND conversation.deleted_at IS NULL AND message.content LIKE $1
        ORDER BY message.created_at DESC
        LIMIT $2`,
      [`%${query.slice(0, 80)}%`, Math.min(Math.max(limit, 1), 20)],
    );
    return rows.map((row) => ({
      id: row.id,
      conversationId: row.conversation_id,
      conversationTitle: row.conversation_title,
      role: row.role,
      content: row.content,
      createdAt: row.created_at,
      score: 0,
    }));
  }
}
