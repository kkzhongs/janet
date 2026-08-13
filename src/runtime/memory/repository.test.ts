import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, getDb } = vi.hoisted(() => {
  const db = {
    execute: vi.fn(),
    select: vi.fn(),
  };
  return {
    db,
    getDb: vi.fn().mockResolvedValue(db),
  };
});

vi.mock("@/services/db", () => ({ getDb }));

import {
  createMemoryCandidate,
  createMemoryItem,
  listMemoryItems,
} from "./repository";

describe("memory runtime repository", () => {
  beforeEach(() => {
    db.execute.mockReset().mockResolvedValue({ rowsAffected: 1 });
    db.select.mockReset();
    getDb.mockClear();
  });

  it("creates an active memory with a revision and source links", async () => {
    const item = await createMemoryItem({
      id: "memory-1",
      canonicalKey: "preference:language",
      kind: "preference",
      scope: "user",
      status: "active",
      title: "Preferred language",
      content: "Use Chinese by default.",
      metadata: { language: "zh-CN" },
      confidence: 0.95,
      importance: 0.8,
      stability: 1,
      sensitivity: "normal",
      firstObservedAt: 100,
      lastConfirmedAt: 100,
      expiresAt: undefined,
      sourceIds: ["source-1", "source-2"],
      actor: "migration",
      reason: "initial import",
    });

    expect(item).toMatchObject({
      id: "memory-1",
      status: "active",
      revision: 1,
      recallCount: 0,
    });
    expect(db.execute).toHaveBeenCalledTimes(5);
    expect(db.execute.mock.calls[0][0]).toContain("INSERT INTO memory_item");
    expect(db.execute.mock.calls[1][0]).toContain("INSERT INTO memory_revision");
    expect(db.execute.mock.calls[2][0]).toContain("INSERT INTO memory_item_fts");
    expect(db.execute.mock.calls[3][0]).toContain("INSERT OR IGNORE INTO memory_item_source");
    expect(db.execute.mock.calls[4][0]).toContain("INSERT OR IGNORE INTO memory_item_source");
  });

  it("keeps candidate proposals separate from active memories", async () => {
    const candidate = await createMemoryCandidate({
      proposed: {
        canonicalKey: "goal:learn-rust",
        kind: "task_learning",
        scope: "user",
        title: "Learn Rust",
        content: "The user plans to learn Rust.",
        confidence: 0.72,
        importance: 0.65,
        stability: 0.3,
        sensitivity: "normal",
        expiresAt: undefined,
        sourceMessageIds: ["message-1"],
        reason: "The user stated this goal once.",
      },
      extractionRunId: "run-1",
    });

    expect(candidate).toMatchObject({ decision: "pending_review" });
    expect(candidate.id).toMatch(/^memory-candidate-/);
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(db.execute.mock.calls[0][0]).toContain("INSERT INTO memory_candidate");
  });

  it("rehydrates structured memory fields from SQLite", async () => {
    db.select.mockResolvedValueOnce([{
      id: "memory-1",
      canonical_key: "preference:language",
      kind: "preference",
      scope: "user",
      status: "active",
      title: "Preferred language",
      content: "Use Chinese by default.",
      metadata_json: '{"language":"zh-CN"}',
      confidence: 0.95,
      importance: 0.8,
      stability: 1,
      sensitivity: "normal",
      first_seen_at: 100,
      last_confirmed_at: 100,
      expires_at: null,
      recall_count: 2,
      last_recalled_at: 200,
      revision: 3,
      created_at: 100,
      updated_at: 201,
    }]);

    await expect(listMemoryItems({ status: "active", limit: 10 })).resolves.toEqual([
      expect.objectContaining({
        id: "memory-1",
        metadata: { language: "zh-CN" },
        recallCount: 2,
        revision: 3,
      }),
    ]);
  });
});
