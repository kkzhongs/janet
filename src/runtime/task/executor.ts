import { executeRuntimeTool } from "@/runtime/tool";
import { getRuntimeTool } from "@/runtime/tool/registry";
import {
  addAgentTaskAttempt,
  addAgentTaskConfirmation,
  findPendingAgentTaskConfirmation,
  getAgentTask,
  updateAgentTaskStatus,
  updateAgentTaskStep,
} from "./service";
import type { AgentTask, AgentTaskRunOutcome, AgentTaskStep } from "./types";

function id(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function unfinishedStep(task: AgentTask): AgentTaskStep | undefined {
  return task.steps.find((step) => step.status !== "succeeded" && step.status !== "skipped");
}

function sanitizeAttemptArgs(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).map(([key, value]) =>
    /(api.?key|token|password|secret|authorization)/i.test(key) ? [key, "[REDACTED]"] : [key, value]
  ));
}

async function waitForConfirmation(task: AgentTask, step: AgentTaskStep, preview: string): Promise<AgentTaskRunOutcome> {
  await updateAgentTaskStep(step.id, "waiting_confirmation");
  await updateAgentTaskStatus(task.id, "waiting_confirmation", { currentStepIndex: step.sequence });
  let confirmation = await findPendingAgentTaskConfirmation(task.id, step.id);
  if (!confirmation) {
    confirmation = {
      id: id("confirm"), taskId: task.id, stepId: step.id, traceId: task.traceId,
      decision: "pending", preview, requestedAt: Date.now(),
    };
    await addAgentTaskConfirmation(confirmation);
  }
  return { kind: "waiting_confirmation", task: { ...task, status: "waiting_confirmation" }, step: { ...step, status: "waiting_confirmation" }, confirmation };
}

/**
 * Runs only the current task's safe, read-only steps. It stops before every
 * step that requires confirmation; no caller can use this function to bypass
 * the tool policy.
 */
export async function runPendingAgentTask(taskId: string): Promise<AgentTaskRunOutcome> {
  let task = await getAgentTask(taskId);
  if (!task) throw new Error(`Task not found: ${taskId}`);
  if (task.status !== "waiting_confirmation" && task.status !== "running") {
    throw new Error(`Task cannot run from status: ${task.status}`);
  }
  const completedSteps: AgentTaskStep[] = [];

  while (true) {
    const step = unfinishedStep(task);
    if (!step) {
      await updateAgentTaskStatus(task.id, "succeeded", { result: { completedSteps: task.steps.length } });
      return { kind: "succeeded", task: { ...task, status: "succeeded" }, completedSteps };
    }
    const tool = step.toolName ? getRuntimeTool(step.toolName) : undefined;
    if (!tool || !step.args) {
      const error = `Task step has no authorized tool or arguments: ${step.title}`;
      await updateAgentTaskStep(step.id, "failed", { error, finishedAt: Date.now() });
      await updateAgentTaskStatus(task.id, "paused", { currentStepIndex: step.sequence, result: { executionError: error } });
      return { kind: "paused", task: { ...task, status: "paused" }, step: { ...step, status: "failed", error }, error };
    }
    if (step.requiresConfirmation || tool.risk !== "read" || tool.confirmation === "always") {
      return waitForConfirmation(task, step, tool.describe(step.args));
    }
    if (!tool.exposures.includes("chat")) {
      const error = `Task step tool is not authorized for chat execution: ${tool.definition.function.name}`;
      await updateAgentTaskStep(step.id, "failed", { error, finishedAt: Date.now() });
      await updateAgentTaskStatus(task.id, "paused", { currentStepIndex: step.sequence, result: { executionError: error } });
      return { kind: "paused", task: { ...task, status: "paused" }, step: { ...step, status: "failed", error }, error };
    }

    const startedAt = Date.now();
    const attemptId = id("attempt");
    await updateAgentTaskStatus(task.id, "running", { currentStepIndex: step.sequence });
    await updateAgentTaskStep(step.id, "running", { startedAt });
    await addAgentTaskAttempt({
      id: attemptId, taskId: task.id, stepId: step.id, traceId: task.traceId,
      toolName: tool.definition.function.name, args: sanitizeAttemptArgs(step.args), status: "running", startedAt,
    });
    const result = await executeRuntimeTool(tool.definition.function.name, step.args, {
      source: "chat", conversationId: task.conversationId, taskId: task.id, traceId: task.traceId,
    }, attemptId);
    const finishedAt = Date.now();
    if (result.error) {
      await addAgentTaskAttempt({
        id: `${attemptId}-final`, taskId: task.id, stepId: step.id, traceId: task.traceId,
        toolName: tool.definition.function.name, args: sanitizeAttemptArgs(step.args), status: "failed",
        error: result.content, startedAt, finishedAt,
      });
      await updateAgentTaskStep(step.id, "failed", { error: result.content, finishedAt });
      await updateAgentTaskStatus(task.id, "paused", { currentStepIndex: step.sequence, result: { executionError: result.content } });
      return { kind: "paused", task: { ...task, status: "paused" }, step: { ...step, status: "failed", error: result.content }, error: result.content };
    }
    await addAgentTaskAttempt({
      id: `${attemptId}-final`, taskId: task.id, stepId: step.id, traceId: task.traceId,
      toolName: tool.definition.function.name, args: sanitizeAttemptArgs(step.args), status: "succeeded",
      resultPreview: result.content.slice(0, 2000), startedAt, finishedAt,
    });
    const completed = { ...step, status: "succeeded" as const, result: { content: result.content }, startedAt, finishedAt };
    await updateAgentTaskStep(step.id, "succeeded", { result: completed.result, startedAt, finishedAt });
    completedSteps.push(completed);
    task = { ...task, status: "running", currentStepIndex: step.sequence, steps: task.steps.map((item) => item.id === step.id ? completed : item) };
  }
}

export function formatAgentTaskRun(outcome: AgentTaskRunOutcome): string {
  if (outcome.kind === "succeeded") {
    const results = outcome.completedSteps
      .map((step) => {
        const content = (step.result as { content?: unknown } | undefined)?.content;
        return typeof content === "string" && content.trim()
          ? `\n\n${step.title}：\n${content.slice(0, 10_000)}`
          : "";
      })
      .filter(Boolean)
      .join("");
    return `\n\n已完成 ${outcome.completedSteps.length} 个只读步骤。${results}`;
  }
  if (outcome.kind === "waiting_confirmation") {
    return `\n\n已完成前置只读步骤。下一步“${outcome.step.title}”需要你的确认，当前未执行。`;
  }
  return `\n\n执行已暂停：${outcome.error}`;
}
