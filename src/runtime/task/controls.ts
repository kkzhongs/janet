import { getRuntimeTool } from "@/runtime/tool/registry";
import { executeRuntimeTool } from "@/runtime/tool";
import { runPendingAgentTask } from "./executor";
import { resumeWorkflowAfterTaskDecision } from "@/runtime/workflow/executor";
import { decideAgentTaskConfirmation, findPendingAgentTaskConfirmation, getAgentTask, getAgentTaskConfirmation, updateAgentTaskStatus, updateAgentTaskStep } from "./service";
import type { AgentTask, AgentTaskRunOutcome } from "./types";

export async function approveAgentTaskConfirmation(confirmationId: string): Promise<AgentTask> {
  const confirmation = await getAgentTaskConfirmation(confirmationId);
  if (!confirmation) throw new Error("Confirmation not found");
  if (confirmation.decision !== "pending") throw new Error("Confirmation has already been decided");
  const task = await getAgentTask(confirmation.taskId);
  if (!task) throw new Error("Task not found");
  const step = task.steps.find((item) => item.id === confirmation.stepId);
  if (!step || !step.requiresConfirmation) throw new Error("Confirmation is not attached to a protected step");
  await decideAgentTaskConfirmation(confirmation.id, "approved");
  // Phase 1 deliberately records authorization without enabling write execution.
  await updateAgentTaskStatus(task.id, "paused", { currentStepIndex: step.sequence, result: { approvalRecorded: true, stepId: step.id, nextAction: "await_controlled_write_runtime" } });
  return { ...task, status: "paused", currentStepIndex: step.sequence };
}

const CONTROLLED_WRITE_TOOLS = new Set(["write_draft", "create_schedule", "create_daily_report"]);

/** Executes one explicitly approved, allowlisted local write. All other writes remain blocked. */
export async function approveAndExecuteControlledConfirmation(confirmationId: string): Promise<AgentTaskRunOutcome> {
  const confirmation = await getAgentTaskConfirmation(confirmationId);
  if (!confirmation || confirmation.decision !== "pending") throw new Error("Confirmation is unavailable");
  const task = await getAgentTask(confirmation.taskId);
  const step = task?.steps.find((item) => item.id === confirmation.stepId);
  if (!task || !step?.args || !step.toolName || !CONTROLLED_WRITE_TOOLS.has(step.toolName)) {
    throw new Error("Only a pending controlled write step can be approved and executed");
  }
  await decideAgentTaskConfirmation(confirmation.id, "approved");
  const startedAt = Date.now();
  await updateAgentTaskStatus(task.id, "running", { currentStepIndex: step.sequence });
  await updateAgentTaskStep(step.id, "running", { startedAt });
  const result = await executeRuntimeTool(step.toolName, step.args, {
    source: "chat", conversationId: task.conversationId, taskId: task.id, traceId: task.traceId,
    approvedConfirmationId: confirmation.id,
  }, `approved-${confirmation.id}`);
  const finishedAt = Date.now();
  if (result.error) {
    await updateAgentTaskStep(step.id, "failed", { error: result.content, finishedAt });
    await updateAgentTaskStatus(task.id, "paused", { currentStepIndex: step.sequence, result: { executionError: result.content } });
    return { kind: "paused", task: { ...task, status: "paused" }, step: { ...step, status: "failed", error: result.content }, error: result.content };
  }
  await updateAgentTaskStep(step.id, "succeeded", { result: { content: result.content }, startedAt, finishedAt });
  await updateAgentTaskStatus(task.id, "waiting_confirmation", { currentStepIndex: step.sequence });
  const outcome = await runPendingAgentTask(task.id);
  await resumeWorkflowAfterTaskDecision(task.id);
  return outcome;
}

/** @deprecated Use approveAndExecuteControlledConfirmation for every allowlisted local write. */
export const approveAndExecuteDraftConfirmation = approveAndExecuteControlledConfirmation;

export async function rejectAgentTaskConfirmation(confirmationId: string): Promise<AgentTaskRunOutcome> {
  const confirmation = await getAgentTaskConfirmation(confirmationId);
  if (!confirmation) throw new Error("Confirmation not found");
  if (confirmation.decision !== "pending") throw new Error("Confirmation has already been decided");
  const task = await getAgentTask(confirmation.taskId);
  if (!task) throw new Error("Task not found");
  const step = task.steps.find((item) => item.id === confirmation.stepId);
  if (!step) throw new Error("Task step not found");
  await decideAgentTaskConfirmation(confirmation.id, "rejected");
  await updateAgentTaskStep(step.id, "skipped", { result: { reason: "rejected_by_user" }, finishedAt: Date.now() });
  await updateAgentTaskStatus(task.id, "waiting_confirmation", { currentStepIndex: step.sequence });
  const outcome = await runPendingAgentTask(task.id);
  await resumeWorkflowAfterTaskDecision(task.id);
  return outcome;
}

/** Retry only a failed read-only step. Confirmation-bound steps cannot be resumed here. */
export async function resumeReadOnlyAgentTask(taskId: string): Promise<AgentTaskRunOutcome> {
  const task = await getAgentTask(taskId);
  if (!task || task.status !== "paused") throw new Error("Only paused tasks can be resumed");
  const step = task.steps.find((item) => item.status === "failed");
  if (!step?.toolName) throw new Error("No failed read-only step is available to resume");
  const tool = getRuntimeTool(step.toolName);
  if (!tool || tool.risk !== "read" || tool.confirmation === "always" || step.requiresConfirmation) throw new Error("Only failed read-only steps can be resumed");
  await updateAgentTaskStep(step.id, "pending");
  await updateAgentTaskStatus(task.id, "waiting_confirmation", { currentStepIndex: step.sequence });
  return runPendingAgentTask(task.id);
}

export async function pauseAgentTask(taskId: string): Promise<void> {
  const task = await getAgentTask(taskId);
  if (!task || task.status === "succeeded" || task.status === "failed" || task.status === "cancelled") {
    throw new Error("Only active tasks can be paused");
  }
  await updateAgentTaskStatus(task.id, "paused", {
    currentStepIndex: task.currentStepIndex ?? null,
    result: { pausedByUser: true, note: "No new task step will be started." },
  });
}

export async function cancelAgentTask(taskId: string): Promise<void> {
  const task = await getAgentTask(taskId);
  if (!task || task.status === "succeeded" || task.status === "failed" || task.status === "cancelled") {
    throw new Error("Only active tasks can be cancelled");
  }
  const waiting = task.steps.find((step) => step.status === "waiting_confirmation");
  if (waiting) {
    const confirmation = await findPendingAgentTaskConfirmation(task.id, waiting.id);
    if (confirmation) await decideAgentTaskConfirmation(confirmation.id, "expired");
  }
  await updateAgentTaskStatus(task.id, "cancelled", {
    currentStepIndex: task.currentStepIndex ?? null,
    result: { cancelledByUser: true },
  });
}
