import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, getDb, documents, snapshots } = vi.hoisted(() => {
  const documents = new Map([
    ["USER.md", { document_key: "USER.md", content: "", char_limit: 1375, revision: 1, updated_at: 1 }],
    ["MEMORY.md", { document_key: "MEMORY.md", content: "", char_limit: 2200, revision: 1, updated_at: 1 }],
  ]);
  const snapshots = new Map<string, Record<string, unknown>>();
  const db = { execute: vi.fn(), select: vi.fn() };
  return { db, getDb: vi.fn().mockResolvedValue(db), documents, snapshots };
});

vi.mock("@/services/db", () => ({ getDb }));

import {
  HERMES_MEMORY_LIMITS,
  buildBuiltinMemoryPrompt,
  appendBuiltinMemoryEntry,
  getOrCreateBuiltinMemorySnapshot,
  removeBuiltinMemoryEntry,
  rebuildBuiltinMemoryDocuments,
} from "./hermesMemory";

describe("Hermes-compatible built-in memory", () => {
  beforeEach(() => {
    documents.set("USER.md", { document_key: "USER.md", content: "", char_limit: 1375, revision: 1, updated_at: 1 });
    documents.set("MEMORY.md", { document_key: "MEMORY.md", content: "", char_limit: 2200, revision: 1, updated_at: 1 });
    snapshots.clear();
    db.execute.mockReset().mockImplementation(async (sql: string, args: unknown[] = []) => {
      if (sql.startsWith("UPDATE memory_builtin_document")) {
        const [, revision, updatedAt, key] = args as [string, number, number, "USER.md" | "MEMORY.md"];
        const existing = documents.get(key)!;
        documents.set(key, { ...existing, content: args[0] as string, revision, updated_at: updatedAt });
      }
      if (sql.includes("INSERT INTO memory_builtin_snapshot")) {
        const [conversationId, userContent, agentContent, userRevision, agentRevision, createdAt] = args as [string, string, string, number, number, number];
        snapshots.set(conversationId, { conversation_id: conversationId, user_content: userContent, agent_content: agentContent, user_revision: userRevision, agent_revision: agentRevision, created_at: createdAt });
      }
      return { rowsAffected: 1 };
    });
    db.select.mockReset().mockImplementation(async (sql: string, args: unknown[] = []) => {
      if (sql.includes("FROM memory_builtin_snapshot")) {
        const snapshot = snapshots.get(args[0] as string);
        return snapshot ? [snapshot] : [];
      }
      if (sql.includes("FROM memory_item")) {
        return [
          { id: "profile", canonical_key: "identity.name", kind: "user_profile", title: "名字", content: "老板叫重", importance: 1, stability: 1, updated_at: 2 },
          { id: "project", canonical_key: "project.root", kind: "project_fact", title: "项目目录", content: "Janet 位于 G:\\F\\janet", importance: 1, stability: 1, updated_at: 2 },
        ];
      }
      if (sql.includes("FROM memory_builtin_document")) return [documents.get(args[0] as "USER.md" | "MEMORY.md")];
      return [];
    });
  });

  it("uses Hermes document limits and keeps documents bounded", async () => {
    const { user, agent } = await rebuildBuiltinMemoryDocuments();
    expect(user.charLimit).toBe(HERMES_MEMORY_LIMITS.user);
    expect(agent.charLimit).toBe(HERMES_MEMORY_LIMITS.agent);
    expect(user.content).toContain("老板叫重");
    expect(agent.content).toContain("G:\\F\\janet");
    expect(user.content.length).toBeLessThanOrEqual(HERMES_MEMORY_LIMITS.user);
    expect(agent.content.length).toBeLessThanOrEqual(HERMES_MEMORY_LIMITS.agent);
  });

  it("freezes one memory snapshot per conversation", async () => {
    const first = await getOrCreateBuiltinMemorySnapshot("conversation-1");
    documents.set("USER.md", { ...documents.get("USER.md")!, content: "later change", revision: 99 });
    const second = await getOrCreateBuiltinMemorySnapshot("conversation-1");
    expect(second).toEqual(first);
    expect(buildBuiltinMemoryPrompt(first)).toContain("USER PROFILE");
    expect(buildBuiltinMemoryPrompt(first)).toContain("Janet 工作记忆");
  });

  it("adds and removes complete entries without exceeding the document contract", async () => {
    await appendBuiltinMemoryEntry("USER.md", "回答偏好: 默认中文");
    await appendBuiltinMemoryEntry("USER.md", "工作习惯: 先验收再汇报");
    await expect(removeBuiltinMemoryEntry("USER.md", "回答偏好: 默认中文")).resolves.toMatchObject({
      content: "工作习惯: 先验收再汇报",
    });
  });
});
