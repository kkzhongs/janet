import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAgentTaskConfirmation: vi.fn(), getAgentTask: vi.fn(), decideAgentTaskConfirmation: vi.fn(), findPendingAgentTaskConfirmation: vi.fn(), updateAgentTaskStatus: vi.fn(), updateAgentTaskStep: vi.fn(), runPendingAgentTask: vi.fn(), getRuntimeTool: vi.fn(), executeRuntimeTool: vi.fn(), resumeWorkflowAfterTaskDecision: vi.fn() }));
vi.mock("./service", () => ({ getAgentTaskConfirmation: mocks.getAgentTaskConfirmation, getAgentTask: mocks.getAgentTask, decideAgentTaskConfirmation: mocks.decideAgentTaskConfirmation, findPendingAgentTaskConfirmation: mocks.findPendingAgentTaskConfirmation, updateAgentTaskStatus: mocks.updateAgentTaskStatus, updateAgentTaskStep: mocks.updateAgentTaskStep }));
vi.mock("./executor", () => ({ runPendingAgentTask: mocks.runPendingAgentTask }));
vi.mock("@/runtime/workflow/executor", () => ({ resumeWorkflowAfterTaskDecision: mocks.resumeWorkflowAfterTaskDecision }));
vi.mock("@/runtime/tool/registry", () => ({ getRuntimeTool: mocks.getRuntimeTool }));
vi.mock("@/runtime/tool", () => ({ executeRuntimeTool: mocks.executeRuntimeTool }));

import { approveAgentTaskConfirmation, approveAndExecuteControlledConfirmation, cancelAgentTask, rejectAgentTaskConfirmation } from "./controls";

const task = { id: "task-1", request: "Write file", status: "waiting_confirmation" as const, traceId: "trace-1", createdAt: 1, updatedAt: 1, steps: [{ id: "step-1", taskId: "task-1", sequence: 0, title: "Write draft", toolName: "write_file", args: {}, status: "waiting_confirmation" as const, requiresConfirmation: true }] };
const confirmation = { id: "confirm-1", taskId: "task-1", stepId: "step-1", traceId: "trace-1", decision: "pending" as const, preview: "Write draft", requestedAt: 1 };

describe("Agent task confirmation controls", () => {
  beforeEach(() => { Object.values(mocks).forEach((mock) => mock.mockReset().mockResolvedValue(undefined)); mocks.getAgentTaskConfirmation.mockResolvedValue(confirmation); mocks.getAgentTask.mockResolvedValue(task); });
  it("records approval but does not execute a protected write", async () => {
    await approveAgentTaskConfirmation("confirm-1");
    expect(mocks.decideAgentTaskConfirmation).toHaveBeenCalledWith("confirm-1", "approved");
    expect(mocks.updateAgentTaskStatus).toHaveBeenCalledWith("task-1", "paused", expect.objectContaining({ currentStepIndex: 0 }));
    expect(mocks.runPendingAgentTask).not.toHaveBeenCalled();
  });
  it("skips a rejected step and continues the task runtime", async () => {
    mocks.runPendingAgentTask.mockResolvedValue({ kind: "succeeded" });
    await rejectAgentTaskConfirmation("confirm-1");
    expect(mocks.updateAgentTaskStep).toHaveBeenCalledWith("step-1", "skipped", expect.any(Object));
    expect(mocks.runPendingAgentTask).toHaveBeenCalledWith("task-1");
    expect(mocks.resumeWorkflowAfterTaskDecision).toHaveBeenCalledWith("task-1");
  });
  it("expires a pending authorization when a task is cancelled", async () => {
    mocks.findPendingAgentTaskConfirmation.mockResolvedValue(confirmation);
    await cancelAgentTask("task-1");
    expect(mocks.decideAgentTaskConfirmation).toHaveBeenCalledWith("confirm-1", "expired");
    expect(mocks.updateAgentTaskStatus).toHaveBeenCalledWith("task-1", "cancelled", expect.any(Object));
  });
  it("executes an approved create_schedule through the controlled write path", async () => {
    const scheduleTask = { ...task, steps: [{ ...task.steps[0], toolName: "create_schedule", args: { title: "Review", date: "2026-08-13", time: "09:00", content: "Review" } }] };
    mocks.getAgentTask.mockResolvedValue(scheduleTask);
    mocks.executeRuntimeTool.mockResolvedValue({ error: false, content: "Created" });
    mocks.runPendingAgentTask.mockResolvedValue({ kind: "succeeded" });
    await approveAndExecuteControlledConfirmation("confirm-1");
    expect(mocks.executeRuntimeTool).toHaveBeenCalledWith("create_schedule", scheduleTask.steps[0].args, expect.objectContaining({ approvedConfirmationId: "confirm-1" }), "approved-confirm-1");
    expect(mocks.resumeWorkflowAfterTaskDecision).toHaveBeenCalledWith("task-1");
  });
  it("executes an approved daily report through the controlled write path", async () => {
    const reportTask = { ...task, steps: [{ ...task.steps[0], toolName: "create_daily_report", args: { date: "2026-08-13", path: "G:\\reports\\daily-report-2026-08-13.md" } }] };
    mocks.getAgentTask.mockResolvedValue(reportTask);
    mocks.executeRuntimeTool.mockResolvedValue({ error: false, content: "Created report" });
    mocks.runPendingAgentTask.mockResolvedValue({ kind: "succeeded" });
    await approveAndExecuteControlledConfirmation("confirm-1");
    expect(mocks.executeRuntimeTool).toHaveBeenCalledWith("create_daily_report", reportTask.steps[0].args, expect.objectContaining({ approvedConfirmationId: "confirm-1" }), "approved-confirm-1");
    expect(mocks.resumeWorkflowAfterTaskDecision).toHaveBeenCalledWith("task-1");
  });
});
