import { beforeAll, describe, expect, it, vi } from "vitest";

const { addToolExecutionLog } = vi.hoisted(() => ({
  addToolExecutionLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/services/db", () => ({ addToolExecutionLog }));

import "./builtins";
import { getRuntimeTool, getRuntimeToolDefinitions } from "./registry";
import { executeRuntimeTool } from "./runtime";
import { registerRuntimeTool } from "./registry";

describe("Tool Runtime catalog", () => {
  it("does not advertise arbitrary command execution to either model catalog", () => {
    const chatTools = getRuntimeToolDefinitions("chat").map((tool) => tool.function.name);
    const systemTools = getRuntimeToolDefinitions("system").map((tool) => tool.function.name);

    expect(chatTools).not.toContain("exec");
    expect(chatTools).not.toContain("write_file");
    expect(chatTools).toContain("write_draft");
    expect(systemTools).not.toContain("exec");
    expect(chatTools).toContain("search_web");
    expect(systemTools).toContain("process_list");
  });
});

describe("Tool Runtime execution", () => {
  const timeoutToolName = "test_runtime_timeout";

  beforeAll(() => {
    if (getRuntimeTool(timeoutToolName)) return;

    registerRuntimeTool({
      definition: {
        type: "function",
        function: {
          name: timeoutToolName,
          description: "Test-only timeout tool",
          parameters: { type: "object", properties: {}, required: [] },
        },
      },
      displayName: "Test timeout tool",
      risk: "read",
      timeoutMs: 10,
      exposures: ["chat"],
      describe: () => "Test timeout tool",
      execute: async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { ok: true, data: "late result" };
      },
      format: (result) => result.error || "success",
    });
  });

  it("times out and writes task and trace audit fields", async () => {
    addToolExecutionLog.mockClear();

    const result = await executeRuntimeTool(timeoutToolName, {}, {
      source: "chat",
      conversationId: "conversation-1",
      taskId: "task-1",
      traceId: "trace-1",
    });

    expect(result.error).toBe(true);
    expect(result.content).toContain("timed out after 10ms");
    expect(addToolExecutionLog).toHaveBeenCalledWith(expect.objectContaining({
      task_id: "task-1",
      trace_id: "trace-1",
      conversation_id: "conversation-1",
      status: "error",
    }));
  });
});
