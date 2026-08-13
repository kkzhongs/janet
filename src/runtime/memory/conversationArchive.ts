import type { StoredConversation } from "@/services/chatPersistence";
import { getDb } from "@/services/db";

/**
 * SQLite is the durable, auditable archive. IndexedDB remains the UI cache
 * during the compatibility period, so this operation must never block chat.
 */
export async function archiveConversation(conversation: StoredConversation): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO memory_conversation (id, title, created_at, updated_at, deleted_at, metadata_json)
     VALUES ($1, $2, $3, $4, NULL, $5)
     ON CONFLICT(id) DO UPDATE SET title = $2, updated_at = $4, deleted_at = NULL, metadata_json = $5`,
    [conversation.id, conversation.title || "Untitled conversation", conversation.createdAt, conversation.updatedAt,
      JSON.stringify({ archiveOrigin: "live", model: conversation.model, provider: conversation.provider })],
  );

  for (const [sequence, message] of (conversation.messages || []).entries()) {
    await db.execute(
      `INSERT INTO memory_message
        (id, conversation_id, sequence, role, content, content_type, tool_call_json, model, provider, created_at, deleted_at)
       VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8, $9, NULL)
       ON CONFLICT(conversation_id, sequence) DO UPDATE SET
         role = $4, content = $5, content_type = $6, model = $7, provider = $8, created_at = $9, deleted_at = NULL`,
      [`memory-message:${conversation.id}:${message.id}`, conversation.id, sequence, message.role, message.content,
        message.imageRef ? "image" : "text", message.model || null, message.provider || null, message.timestamp],
    );
    try {
      const messageId = `memory-message:${conversation.id}:${message.id}`;
      await db.execute("DELETE FROM memory_message_fts WHERE message_id = $1", [messageId]);
      await db.execute(
        "INSERT INTO memory_message_fts (message_id, conversation_id, content) VALUES ($1, $2, $3)",
        [messageId, conversation.id, message.content],
      );
    } catch (error) {
      console.warn("[MemoryRuntime] Session FTS update skipped", error);
    }
  }

  await db.execute(
    "UPDATE memory_message SET deleted_at = $1 WHERE conversation_id = $2 AND sequence >= $3 AND deleted_at IS NULL",
    [Date.now(), conversation.id, conversation.messages.length],
  );
  try {
    await db.execute(
      "DELETE FROM memory_message_fts WHERE message_id IN (SELECT id FROM memory_message WHERE conversation_id = $1 AND deleted_at IS NOT NULL)",
      [conversation.id],
    );
  } catch (error) {
    console.warn("[MemoryRuntime] Session FTS cleanup skipped", error);
  }
}

export async function archiveConversationDeletion(conversationId: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE memory_conversation SET deleted_at = $1, updated_at = $1 WHERE id = $2 AND deleted_at IS NULL",
    [Date.now(), conversationId],
  );
  try {
    await db.execute("DELETE FROM memory_message_fts WHERE conversation_id = $1", [conversationId]);
  } catch (error) {
    console.warn("[MemoryRuntime] Session FTS deletion skipped", error);
  }
}
