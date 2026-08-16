import { describe, expect, it, vi } from "vitest";

const { createAgentTask } = vi.hoisted(() => ({
  createAgentTask: vi.fn(),
}));

vi.mock("@/runtime/task", () => ({ createAgentTask }));

import { createConversationTask, routeConversation } from "./router";

const weatherQuery = "\u4eca\u5929\u676d\u5dde\u5929\u6c14\u600e\u4e48\u6837";
const chatQuery = "\u966a\u6211\u804a\u4e00\u4f1a\u513f\u5427";
const explicitMcpQuery = "\u8bf7\u8c03\u7528 MCP \u5de5\u5177 Plugin Echo MCP \u7684 echo\uff0c\u6587\u672c\uff1aJanet \u63d2\u4ef6\u9a8c\u6536";
const organizeDownloads = "\u5e2e\u6211\u6574\u7406\u4e0b\u8f7d\u6587\u4ef6\u5939";
const reportRequest = "\u751f\u6210\u672c\u5468\u5de5\u4f5c\u603b\u7ed3\u62a5\u544a";
const workspaceDraftRequest =
  "\u5728 G:\\F\\janet\\test \u521b\u5efa\u4e00\u4e2a\u8349\u7a3f\u6587\u4ef6 G:\\F\\janet\\test\\hello.md\uff0c\u5185\u5bb9\u4e3a\uff1aJanet \u624b\u5de5\u9a8c\u6536\u6d4b\u8bd5";

describe("Conversation Router", () => {
  it("keeps ordinary chat and simple live queries on the chat path", () => {
    expect(routeConversation(weatherQuery)).toEqual({ kind: "chat", reason: "simple_query" });
    expect(routeConversation(chatQuery)).toEqual({ kind: "chat", reason: "default" });
    expect(routeConversation(explicitMcpQuery)).toEqual({ kind: "chat", reason: "explicit_mcp" });
  });

  it("routes explicit workspace work and artifact requests to a task", () => {
    expect(routeConversation(organizeDownloads)).toEqual({ kind: "task", reason: "workspace_action" });
    expect(routeConversation(reportRequest)).toEqual({ kind: "task", reason: "artifact_request" });
    expect(routeConversation("/task \u626b\u63cf\u8fd9\u4e2a\u9879\u76ee\u5e76\u603b\u7ed3")).toEqual({
      kind: "task",
      reason: "explicit_prefix",
    });
  });

  it("routes a Windows-path draft request into the task runtime", () => {
    expect(routeConversation(workspaceDraftRequest)).toEqual({
      kind: "task",
      reason: "artifact_request",
    });
  });

  it("persists task requests with their conversation and trace identity", async () => {
    createAgentTask.mockResolvedValue({ id: "task-1", status: "draft" });

    const result = await createConversationTask({
      content: workspaceDraftRequest,
      conversationId: "conversation-1",
      traceId: "trace-1",
    });

    expect(result).toMatchObject({ route: { kind: "task" }, task: { id: "task-1" } });
    expect(createAgentTask).toHaveBeenCalledWith({
      conversationId: "conversation-1",
      request: workspaceDraftRequest,
      status: "draft",
      traceId: "trace-1",
    });
  });
});
