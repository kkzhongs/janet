import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, getDb } = vi.hoisted(() => {
  const db = { execute: vi.fn() };
  return { db, getDb: vi.fn().mockResolvedValue(db) };
});

vi.mock("@/services/db", () => ({ getDb }));

import { archiveConversation, archiveConversationDeletion } from "./conversationArchive";

describe("memory conversation archive", () => {
  beforeEach(() => {
    db.execute.mockReset().mockResolvedValue({ rowsAffected: 1 });
  });

  it("upserts a conversation and ordered messages without blocking on existing records", async () => {
    await archiveConversation({
      id: "conversation-1",
      title: "Archive test",
      createdAt: 100,
      updatedAt: 120,
      model: "model-a",
      provider: "provider-a",
      nsfwTurnsRemaining: 0,
      intimacyLevel: "none",
      peakIntensity: 0,
      afterglowTurnsRemaining: 0,
      messages: [
        { id: "message-1", role: "user", content: "Hello", timestamp: 110 },
        { id: "message-2", role: "assistant", content: "Hi", timestamp: 120 },
      ],
    });

    expect(db.execute).toHaveBeenCalledTimes(9);
    expect(db.execute.mock.calls[0][0]).toContain("INSERT INTO memory_conversation");
    expect(db.execute.mock.calls[1][0]).toContain("INSERT INTO memory_message");
    expect(db.execute.mock.calls[2][0]).toContain("DELETE FROM memory_message_fts");
    expect(db.execute.mock.calls[4][1]).toEqual(expect.arrayContaining(["memory-message:conversation-1:message-2", 1]));
    expect(db.execute.mock.calls[7][0]).toContain("UPDATE memory_message SET deleted_at");
    expect(db.execute.mock.calls[8][0]).toContain("DELETE FROM memory_message_fts");
  });

  it("soft-deletes an archived conversation when the user deletes it", async () => {
    await archiveConversationDeletion("conversation-1");
    expect(db.execute.mock.calls[0][0]).toContain("UPDATE memory_conversation SET deleted_at");
    expect(db.execute.mock.calls[1][0]).toContain("DELETE FROM memory_message_fts");
  });
});
