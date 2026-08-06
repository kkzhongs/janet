import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAgentTask: vi.fn(), updateAgentTaskStatus: vi.fn(), updateAgentTaskStep: vi.fn(),
  addAgentTaskAttempt: vi.fn(), addAgentTaskConfirmation: vi.fn(), findPendingAgentTaskConfirmation: vi.fn(),
  executeRuntimeTool: vi.fn(), getRuntimeTool: vi.fn(),
}));

vi.mock("./service", () => ({
  getAgentTask: mocks.getAgentTask, updateAgentTaskStatus: mocks.updateAgentTaskStatus,
  updateAgentTaskStep: mocks.updateAgentTaskStep, addAgentTaskAttempt: mocks.addAgentTaskAttempt,
  addAgentTaskConfirmation: mocks.addAgentTaskConfirmation, findPendingAgentTaskConfirmation: mocks.findPendingAgentTaskConfirmation,
}));
vi.mock("@/runtime/tool", () => ({ executeRuntimeTool: mocks.executeRuntimeTool }));
vi.mock("@/runtime/tool/registry", () => ({ getRuntimeTool: mocks.getRuntimeTool }));

import { formatAgentTaskRun, runPendingAgentTask } from "./executor";

const readTool = { definition: { function: { name: "list_dir" } }, risk: "read", confirmation: undefined, exposures: ["chat"], describe: () => "List directory" };
const writeTool = { definition: { function: { name: "write_file" } }, risk: "write", confirmation: undefined, exposures: ["chat"], describe: () => "Write file" };
const task = {
  id: "task-1", conversationId: "conversation-1", request: "Inspect files", status: "waiting_confirmation" as const,
  traceId: "trace-1", createdAt: 1, updatedAt: 1,
  steps: [
    { id: "step-read", taskId: "task-1", sequence: 0, title: "List files", toolName: "list_dir", args: { path: "." }, status: "pending" as const, requiresConfirmation: false },
    { id: "step-write", taskId: "task-1", sequence: 1, title: "Write draft", toolName: "write_file", args: { path: "draft.md", content: "x" }, status: "waiting_confirmation" as const, requiresConfirmation: true },
  ],
};

describe("Agent task executor", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.getAgentTask.mockResolvedValue(task);
    mocks.getRuntimeTool.mockImplementation((name: string) => name === "list_dir" ? readTool : writeTool);
    mocks.executeRuntimeTool.mockResolvedValue({ content: "a.md" });
    mocks.findPendingAgentTaskConfirmation.mockResolvedValue(null);
    mocks.updateAgentTaskStatus.mockResolvedValue(undefined);
    mocks.updateAgentTaskStep.mockResolvedValue(undefined);
    mocks.addAgentTaskAttempt.mockResolvedValue(undefined);
    mocks.addAgentTaskConfirmation.mockResolvedValue(undefined);
  });

  it("executes only the leading read step and records a confirmation before a write", async () => {
    const outcome = await runPendingAgentTask("task-1");
    expect(outcome.kind).toBe("waiting_confirmation");
    expect(mocks.executeRuntimeTool).toHaveBeenCalledWith("list_dir", { path: "." }, expect.objectContaining({ taskId: "task-1", traceId: "trace-1" }), expect.any(String));
    expect(mocks.executeRuntimeTool).toHaveBeenCalledTimes(1);
    expect(mocks.addAgentTaskConfirmation).toHaveBeenCalledWith(expect.objectContaining({ stepId: "step-write", decision: "pending" }));
  });

  it("shows successful read-only tool results in the chat summary", () => {
    expect(formatAgentTaskRun({
      kind: "succeeded",
      task: { ...task, status: "succeeded" },
      completedSteps: [{ ...task.steps[0], status: "succeeded", result: { content: "Janet 手工验收测试" } }],
    })).toContain("Janet 手工验收测试");
  });
});
