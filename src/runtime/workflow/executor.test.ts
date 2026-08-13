import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getRuntimeTool: vi.fn(), executeRuntimeTool: vi.fn(), createAgentTask: vi.fn(), runPendingAgentTask: vi.fn() }));
vi.mock("@/runtime/tool", () => mocks);
vi.mock("@/runtime/task", () => ({ createAgentTask: mocks.createAgentTask, runPendingAgentTask: mocks.runPendingAgentTask }));
import { runReadOnlyWorkflow } from "./executor";
import { useSettingsStore } from "@/stores/settingsStore";

const base = { id: "wf-1", name: "Read", description: "", active: true, createdAt: 1, updatedAt: 1 };
describe("read-only workflow executor", () => {
  beforeEach(() => {
    mocks.getRuntimeTool.mockReset();
    mocks.executeRuntimeTool.mockReset();
    mocks.createAgentTask.mockReset();
    mocks.runPendingAgentTask.mockReset();
    useSettingsStore.setState({ authorizedWorkspacePath: "\\\\?\\G:\\work" });
  });
  it("executes a linear read action through Tool Runtime", async () => {
    mocks.getRuntimeTool.mockReturnValue({ risk: "read" });
    mocks.executeRuntimeTool.mockResolvedValue({ error: false, content: "Windows" });
    const result = await runReadOnlyWorkflow({ ...base, nodes: [
      { id: "start", type: "trigger", label: "Start", config: {}, position: { x: 0, y: 0 } },
      { id: "info", type: "action", label: "System info", config: { toolName: "system_info", args: {} }, position: { x: 1, y: 0 } },
      { id: "end", type: "end", label: "End", config: {}, position: { x: 2, y: 0 } },
    ], edges: [{ id: "1", source: "start", target: "info" }, { id: "2", source: "info", target: "end" }] });
    expect(result.status).toBe("succeeded");
    expect(mocks.executeRuntimeTool).toHaveBeenCalledWith("system_info", {}, expect.objectContaining({ source: "system-agent" }), "workflow-node-info");
  });
  it("blocks unsupported write tools instead of executing them", async () => {
    mocks.getRuntimeTool.mockReturnValue({ risk: "write" });
    const result = await runReadOnlyWorkflow({ ...base, nodes: [
      { id: "start", type: "trigger", label: "Start", config: {}, position: { x: 0, y: 0 } },
      { id: "write", type: "action", label: "Write", config: { toolName: "file_copy", args: {} }, position: { x: 1, y: 0 } },
    ], edges: [{ id: "1", source: "start", target: "write" }] });
    expect(result.status).toBe("blocked");
    expect(mocks.executeRuntimeTool).not.toHaveBeenCalled();
  });
  it("queues a draft write as a separately confirmed agent task", async () => {
    mocks.getRuntimeTool.mockReturnValue({ risk: "write" });
    mocks.createAgentTask.mockResolvedValue({ id: "task-draft" });
    mocks.runPendingAgentTask.mockResolvedValue({ kind: "waiting_confirmation" });
    const result = await runReadOnlyWorkflow({ ...base, nodes: [
      { id: "start", type: "trigger", label: "Start", config: {}, position: { x: 0, y: 0 } },
      { id: "draft", type: "action", label: "Create draft", config: { toolName: "write_draft", args: { path: "$workspace\\draft.md", content: "hello" } }, position: { x: 1, y: 0 } },
    ], edges: [{ id: "1", source: "start", target: "draft" }] });
    expect(result).toMatchObject({ status: "waiting_confirmation", confirmationTaskId: "task-draft" });
    expect(mocks.executeRuntimeTool).not.toHaveBeenCalled();
    expect(mocks.createAgentTask).toHaveBeenCalledWith(expect.objectContaining({
      status: "waiting_confirmation",
      steps: [expect.objectContaining({ args: { path: "G:\\work\\draft.md", content: "hello" } })],
    }));
  });
});
