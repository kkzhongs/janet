import { executeRuntimeTool, getRuntimeTool } from "@/runtime/tool";
import { createAgentTask, getAgentTask, runPendingAgentTask } from "@/runtime/task";
import type { Workflow, WorkflowNode } from "@/stores/workflowStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { AIAPIClient } from "@/services/api/client";
import type { ChatMessage } from "@/services/api/types";
import { appendWorkflowRunStep, createWorkflowRun, finishWorkflowRun, getWorkflowRunByConfirmationTaskId, resumeWorkflowRun } from "./repository";

export interface WorkflowRunStep {
  nodeId: string;
  label: string;
  status: "succeeded" | "skipped" | "failed" | "blocked" | "waiting_confirmation";
  detail: string;
}

export interface WorkflowRunResult {
  workflowId: string;
  traceId: string;
  status: "succeeded" | "failed" | "blocked" | "waiting_confirmation";
  confirmationTaskId?: string;
  steps: WorkflowRunStep[];
  startedAt: number;
  finishedAt: number;
}

export type WorkflowRunStatus = WorkflowRunResult["status"] | "running";

function nextNode(workflow: Workflow, nodeId: string, branch?: boolean): WorkflowNode | undefined {
  const outgoing = workflow.edges.filter((edge) => edge.source === nodeId);
  if (branch !== undefined) {
    const label = branch ? "true" : "false";
    const selected = outgoing.find((edge) => edge.label?.toLowerCase() === label);
    if (!selected) throw new Error(`Condition node ${nodeId} has no ${label} branch`);
    return workflow.nodes.find((node) => node.id === selected.target);
  }
  if (outgoing.length > 1) throw new Error(`Workflow node ${nodeId} has multiple outgoing edges`);
  return outgoing.length ? workflow.nodes.find((node) => node.id === outgoing[0].target) : undefined;
}

function resolveArgs(args: Record<string, unknown>): Record<string, unknown> {
  // Tauri/Rust canonicalization can return \\?\C:\\... on Windows. Keep the
  // persisted native root authoritative, but pass normal drive paths to tools
  // so their JSON schema and preview remain portable and readable.
  const workspace = useSettingsStore.getState().authorizedWorkspacePath
    .replace(/^\\\\\?\\/, "")
    .replace(/[\\/]+$/, "");
  return Object.fromEntries(Object.entries(args).map(([key, value]) => {
    if (typeof value !== "string" || !value.startsWith("$workspace")) return [key, value];
    const relativePath = value.slice("$workspace".length).replace(/^[\\/]+/, "");
    return [key, relativePath ? `${workspace}\\${relativePath}` : workspace];
  }));
}

function readBoolean(value: unknown): boolean | undefined {
  if (value === true || value === false) return value;
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase();
  if (["true", "yes", "是", "通过", "满足"].includes(normalized)) return true;
  if (["false", "no", "否", "不通过", "不满足"].includes(normalized)) return false;
  return undefined;
}

async function runAiNode(node: WorkflowNode, context: Record<string, unknown>): Promise<{ output: string; boolean?: boolean }> {
  const prompt = typeof node.config.prompt === "string" ? node.config.prompt.trim() : "";
  if (!prompt) throw new Error("AI node requires a prompt");
  const settings = useSettingsStore.getState();
  const config = settings.getActiveConfig();
  if (!config || (config.provider !== "ollama" && !config.apiKey)) throw new Error("AI node requires a configured model API key");
  const mode = node.config.mode === "boolean" ? "boolean" : "text";
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: mode === "boolean"
        ? "You are a workflow decision node. Reply with exactly true or false, without explanation."
        : "You are a workflow text node. Return a concise result without tool calls.",
    },
    { role: "user", content: `${prompt}\n\nWorkflow context:\n${JSON.stringify(context)}` },
  ];
  const output = (await new AIAPIClient(config).chatComplete({
    model: settings.activeModel, messages, temperature: 0, max_tokens: mode === "boolean" ? 8 : 500, stream: false,
  })).trim();
  const boolean = mode === "boolean" ? readBoolean(output) : undefined;
  if (mode === "boolean" && boolean === undefined) throw new Error("AI decision node must return true or false");
  return { output, boolean };
}

/**
 * V1 executor is intentionally narrow and deterministic. Read actions run directly;
 * the only allowed write action is a draft that becomes a separate confirmation task.
 * It delegates each tool call to Tool Runtime, keeping authorization and audit
 * behavior identical to chat and agent tasks.
 */
export async function runReadOnlyWorkflow(workflow: Workflow): Promise<WorkflowRunResult> {
  const startedAt = Date.now();
  const traceId = `workflow-${workflow.id}-${startedAt}`;
  const steps: WorkflowRunStep[] = [];
  const context: Record<string, unknown> = {};
  const storedRun = await createWorkflowRun(workflow, traceId);
  let persistedStepCount = 0;
  const record = async (step: WorkflowRunStep) => {
    steps.push(step);
    await appendWorkflowRunStep(storedRun.id, step, persistedStepCount++);
  };
  const complete = async (result: WorkflowRunResult, error?: string): Promise<WorkflowRunResult> => {
    const lastStep = steps.length ? steps[steps.length - 1] : undefined;
    await finishWorkflowRun(storedRun, result, { currentNodeId: lastStep?.nodeId, context, error });
    return result;
  };
  try {
    if (!workflow.active) throw new Error("Workflow is paused");
    const triggers = workflow.nodes.filter((node) => node.type === "trigger");
    if (triggers.length !== 1) throw new Error("Workflow must have exactly one trigger node");

    let node: WorkflowNode | undefined = triggers[0];
    const visited = new Set<string>();
    while (node) {
      if (visited.has(node.id)) throw new Error("Workflow contains a cycle");
      visited.add(node.id);

      let selectedBranch: boolean | undefined;
      if (node.type === "trigger") {
        await record({ nodeId: node.id, label: node.label, status: "succeeded", detail: "Triggered manually" });
      } else if (node.type === "end") {
        await record({ nodeId: node.id, label: node.label, status: "succeeded", detail: "Workflow completed" });
        return complete({ workflowId: workflow.id, traceId, status: "succeeded", steps, startedAt, finishedAt: Date.now() });
      } else if (node.type === "condition") {
        const key = typeof node.config.contextKey === "string" ? node.config.contextKey : "lastSuccess";
        const actual = key === "lastSuccess" ? steps[steps.length - 1]?.status === "succeeded" : readBoolean(context[key]);
        if (actual === undefined) throw new Error(`Condition node ${node.id} requires boolean context key ${key}`);
        selectedBranch = actual;
        await record({ nodeId: node.id, label: node.label, status: "succeeded", detail: `Condition ${key} = ${actual}` });
      } else if (node.type === "ai") {
        const result = await runAiNode(node, context);
        const key = typeof node.config.outputKey === "string" && node.config.outputKey.trim() ? node.config.outputKey.trim() : node.id;
        context[key] = result.boolean === undefined ? result.output : result.boolean;
        await record({ nodeId: node.id, label: node.label, status: "succeeded", detail: result.output.slice(0, 1_000) });
      } else if (node.type === "action") {
        const toolName = typeof node.config.toolName === "string" ? node.config.toolName : "";
        const tool = getRuntimeTool(toolName);
        if (!tool) {
          await record({ nodeId: node.id, label: node.label, status: "blocked", detail: "Workflow action does not name a registered tool" });
          return complete({ workflowId: workflow.id, traceId, status: "blocked", steps, startedAt, finishedAt: Date.now() });
        }
        const rawArgs = node.config.args && typeof node.config.args === "object" && !Array.isArray(node.config.args)
          ? node.config.args as Record<string, unknown> : {};
        const args = resolveArgs(rawArgs);
        if (tool.risk !== "read") {
          if (toolName !== "write_draft") {
            await record({ nodeId: node.id, label: node.label, status: "blocked", detail: "This write action is not supported by the controlled workflow runtime" });
            return complete({ workflowId: workflow.id, traceId, status: "blocked", steps, startedAt, finishedAt: Date.now() });
          }
          const task = await createAgentTask({
            request: `Workflow ${workflow.name}: ${node.label}`,
            traceId,
            status: "waiting_confirmation",
            steps: [{ id: `workflow-step-${node.id}-${startedAt}`, title: node.label, toolName, args, status: "waiting_confirmation", requiresConfirmation: true, idempotencyKey: `${workflow.id}-${node.id}-${startedAt}` }],
          });
          const outcome = await runPendingAgentTask(task.id);
          if (outcome.kind !== "waiting_confirmation") throw new Error("Workflow draft action did not enter confirmation state");
          await record({ nodeId: node.id, label: node.label, status: "waiting_confirmation", detail: `Task ${task.id} is waiting for your confirmation` });
          return complete({ workflowId: workflow.id, traceId, status: "waiting_confirmation", confirmationTaskId: task.id, steps, startedAt, finishedAt: Date.now() });
        }
        const result = await executeRuntimeTool(toolName, args, { source: "system-agent", traceId }, `workflow-node-${node.id}`);
        if (result.error) {
          await record({ nodeId: node.id, label: node.label, status: "failed", detail: result.content });
          return complete({ workflowId: workflow.id, traceId, status: "failed", steps, startedAt, finishedAt: Date.now() }, result.content);
        }
        context[node.id] = result.content;
        context.lastSuccess = true;
        await record({ nodeId: node.id, label: node.label, status: "succeeded", detail: result.content.slice(0, 1_000) });
      }
      node = nextNode(workflow, node.id, selectedBranch);
    }
    throw new Error("Workflow must reach an end node");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    await record({ nodeId: "runtime", label: "Workflow runtime", status: "failed", detail });
    return complete({ workflowId: workflow.id, traceId, status: "failed", steps, startedAt, finishedAt: Date.now() }, detail);
  }
}

/**
 * Continues exactly one paused workflow after its linked task was decided.
 * The protected write itself remains exclusively in Agent Task controls.
 */
export async function resumeWorkflowAfterTaskDecision(taskId: string): Promise<WorkflowRunResult | null> {
  const run = await getWorkflowRunByConfirmationTaskId(taskId);
  if (!run || run.status !== "waiting_confirmation" || !run.currentNodeId) return null;
  const task = await getAgentTask(taskId);
  const taskStep = task?.steps.find((step) => step.status === "succeeded" || step.status === "skipped");
  if (!taskStep) return null;

  const workflow = run.workflowSnapshot;
  const steps = [...run.steps];
  const context: Record<string, unknown> = { ...run.context, lastSuccess: taskStep.status === "succeeded", confirmationTaskId: taskId, confirmationOutcome: taskStep.status };
  let sequence = steps.length;
  const record = async (step: WorkflowRunStep) => {
    steps.push(step);
    await appendWorkflowRunStep(run.id, step, sequence++);
  };
  const complete = async (status: WorkflowRunResult["status"], error?: string): Promise<WorkflowRunResult> => {
    const result: WorkflowRunResult = { workflowId: workflow.id, traceId: run.traceId, status, steps, startedAt: run.startedAt, finishedAt: Date.now() };
    await finishWorkflowRun(run, result, { currentNodeId: steps.length ? steps[steps.length - 1].nodeId : undefined, context, error });
    return result;
  };

  await resumeWorkflowRun(run, context);
  await record({ nodeId: run.currentNodeId, label: "确认结果", status: taskStep.status === "succeeded" ? "succeeded" : "skipped", detail: taskStep.status === "succeeded" ? `Confirmed task ${taskId} completed` : `Confirmed task ${taskId} was rejected` });
  let node = nextNode(workflow, run.currentNodeId);
  const visited = new Set<string>([run.currentNodeId]);
  try {
    while (node) {
      if (visited.has(node.id)) throw new Error("Workflow contains a cycle");
      visited.add(node.id);
      let branch: boolean | undefined;
      if (node.type === "end") {
        await record({ nodeId: node.id, label: node.label, status: "succeeded", detail: "Workflow completed after confirmation" });
        return complete("succeeded");
      }
      if (node.type === "condition") {
        const key = typeof node.config.contextKey === "string" ? node.config.contextKey : "lastSuccess";
        const actual = readBoolean(context[key]);
        if (actual === undefined) throw new Error(`Condition node ${node.id} requires boolean context key ${key}`);
        branch = actual;
        await record({ nodeId: node.id, label: node.label, status: "succeeded", detail: `Condition ${key} = ${actual}` });
      } else if (node.type === "ai") {
        const result = await runAiNode(node, context);
        const key = typeof node.config.outputKey === "string" && node.config.outputKey.trim() ? node.config.outputKey.trim() : node.id;
        context[key] = result.boolean === undefined ? result.output : result.boolean;
        await record({ nodeId: node.id, label: node.label, status: "succeeded", detail: result.output.slice(0, 1_000) });
      } else if (node.type === "action") {
        const toolName = typeof node.config.toolName === "string" ? node.config.toolName : "";
        const tool = getRuntimeTool(toolName);
        if (!tool || tool.risk !== "read") throw new Error("Workflow continuation only supports read actions after confirmation");
        const rawArgs = node.config.args && typeof node.config.args === "object" && !Array.isArray(node.config.args) ? node.config.args as Record<string, unknown> : {};
        const result = await executeRuntimeTool(toolName, resolveArgs(rawArgs), { source: "system-agent", traceId: run.traceId }, `workflow-resume-${run.id}-${node.id}`);
        if (result.error) throw new Error(result.content);
        context[node.id] = result.content;
        context.lastSuccess = true;
        await record({ nodeId: node.id, label: node.label, status: "succeeded", detail: result.content.slice(0, 1_000) });
      } else if (node.type === "trigger") {
        throw new Error("Workflow continuation cannot return to its trigger");
      }
      node = nextNode(workflow, node.id, branch);
    }
    throw new Error("Workflow continuation must reach an end node");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    await record({ nodeId: "runtime", label: "Workflow runtime", status: "failed", detail });
    return complete("failed", detail);
  }
}
