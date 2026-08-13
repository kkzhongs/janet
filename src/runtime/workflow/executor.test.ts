import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getRuntimeTool: vi.fn(), executeRuntimeTool: vi.fn(), createAgentTask: vi.fn(), runPendingAgentTask: vi.fn(), getAgentTask: vi.fn(), chatComplete: vi.fn(), getWorkflowRunByConfirmationTaskId: vi.fn(), resumeWorkflowRun: vi.fn(), appendWorkflowRunStep: vi.fn(), finishWorkflowRun: vi.fn(), createWorkflowRun: vi.fn() }));
vi.mock("@/runtime/tool", () => mocks);
vi.mock("@/runtime/task", () => ({ createAgentTask: mocks.createAgentTask, runPendingAgentTask: mocks.runPendingAgentTask, getAgentTask: mocks.getAgentTask }));
vi.mock("@/services/api/client", () => ({ AIAPIClient: class { chatComplete = mocks.chatComplete; } }));
vi.mock("./repository", () => ({ createWorkflowRun: mocks.createWorkflowRun, appendWorkflowRunStep: mocks.appendWorkflowRunStep, finishWorkflowRun: mocks.finishWorkflowRun, getWorkflowRunByConfirmationTaskId: mocks.getWorkflowRunByConfirmationTaskId, resumeWorkflowRun: mocks.resumeWorkflowRun }));
import { resumeWorkflowAfterTaskDecision, runReadOnlyWorkflow } from "./executor";
import { useSettingsStore } from "@/stores/settingsStore";

const base = { id: "wf-1", name: "Read", description: "", active: true, createdAt: 1, updatedAt: 1 };
describe("read-only workflow executor", () => {
  beforeEach(() => {
    mocks.getRuntimeTool.mockReset();
    mocks.executeRuntimeTool.mockReset();
    mocks.createAgentTask.mockReset();
    mocks.runPendingAgentTask.mockReset();
    mocks.getAgentTask.mockReset();
    mocks.getWorkflowRunByConfirmationTaskId.mockReset();
    mocks.resumeWorkflowRun.mockReset();
    mocks.appendWorkflowRunStep.mockReset();
    mocks.finishWorkflowRun.mockReset();
    mocks.createWorkflowRun.mockReset().mockImplementation(async (workflow: { id: string }, traceId: string) => ({ id: "run-1", workflowId: workflow.id, traceId, status: "running", steps: [], context: {}, startedAt: 1, updatedAt: 1 }));
    mocks.chatComplete.mockReset();
    useSettingsStore.setState({ authorizedWorkspacePath: "\\\\?\\G:\\work" });
  });
  it("uses a boolean AI output to take the matching labelled condition branch", async () => {
    useSettingsStore.setState({ activeProvider: "ollama", activeModel: "janet" });
    mocks.chatComplete.mockResolvedValue("false");
    const result = await runReadOnlyWorkflow({ ...base, nodes: [
      { id: "start", type: "trigger", label: "Start", config: {}, position: { x: 0, y: 0 } },
      { id: "ai", type: "ai", label: "Decision", config: { mode: "boolean", outputKey: "approved", prompt: "Should this pass?" }, position: { x: 1, y: 0 } },
      { id: "branch", type: "condition", label: "Branch", config: { contextKey: "approved" }, position: { x: 2, y: 0 } },
      { id: "yes", type: "end", label: "Yes", config: {}, position: { x: 3, y: 0 } },
      { id: "no", type: "end", label: "No", config: {}, position: { x: 3, y: 1 } },
    ], edges: [
      { id: "1", source: "start", target: "ai" }, { id: "2", source: "ai", target: "branch" },
      { id: "3", source: "branch", target: "yes", label: "true" }, { id: "4", source: "branch", target: "no", label: "false" },
    ] });
    expect(result).toMatchObject({ status: "succeeded" });
    expect(result.steps.map((step) => step.nodeId)).toEqual(["start", "ai", "branch", "no"]);
  });
  it("continues after an approved workflow task without re-running the write node", async () => {
    mocks.getWorkflowRunByConfirmationTaskId.mockResolvedValue({ id: "run-1", workflowId: "wf-1", traceId: "trace-1", status: "waiting_confirmation", currentNodeId: "draft", startedAt: 1, updatedAt: 1, context: {}, steps: [], workflowSnapshot: { ...base, nodes: [
      { id: "start", type: "trigger", label: "Start", config: {}, position: { x: 0, y: 0 } },
      { id: "draft", type: "action", label: "Draft", config: { toolName: "write_draft" }, position: { x: 1, y: 0 } },
      { id: "end", type: "end", label: "End", config: {}, position: { x: 2, y: 0 } },
    ], edges: [{ id: "1", source: "start", target: "draft" }, { id: "2", source: "draft", target: "end" }] } });
    mocks.getAgentTask.mockResolvedValue({ id: "task-1", steps: [{ id: "write", status: "succeeded" }] });
    const result = await resumeWorkflowAfterTaskDecision("task-1");
    expect(result).toMatchObject({ status: "succeeded" });
    expect(mocks.executeRuntimeTool).not.toHaveBeenCalled();
    expect(mocks.appendWorkflowRunStep).toHaveBeenCalledWith("run-1", expect.objectContaining({ nodeId: "end" }), 1);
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
