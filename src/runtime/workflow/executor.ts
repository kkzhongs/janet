import { executeRuntimeTool, getRuntimeTool } from "@/runtime/tool";
import { createAgentTask, runPendingAgentTask } from "@/runtime/task";
import type { Workflow, WorkflowNode } from "@/stores/workflowStore";
import { useSettingsStore } from "@/stores/settingsStore";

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

function nextNode(workflow: Workflow, nodeId: string): WorkflowNode | undefined {
  const outgoing = workflow.edges.filter((edge) => edge.source === nodeId);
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
  try {
    if (!workflow.active) throw new Error("Workflow is paused");
    const triggers = workflow.nodes.filter((node) => node.type === "trigger");
    if (triggers.length !== 1) throw new Error("Workflow must have exactly one trigger node");

    let node: WorkflowNode | undefined = triggers[0];
    const visited = new Set<string>();
    while (node) {
      if (visited.has(node.id)) throw new Error("Workflow contains a cycle");
      visited.add(node.id);

      if (node.type === "trigger") {
        steps.push({ nodeId: node.id, label: node.label, status: "succeeded", detail: "Triggered manually" });
      } else if (node.type === "end") {
        steps.push({ nodeId: node.id, label: node.label, status: "succeeded", detail: "Workflow completed" });
        return { workflowId: workflow.id, traceId, status: "succeeded", steps, startedAt, finishedAt: Date.now() };
      } else if (node.type === "condition") {
        const expected = node.config.expected === undefined ? true : node.config.expected;
        const actual = steps[steps.length - 1]?.status === "succeeded";
        if (actual !== expected) {
          steps.push({ nodeId: node.id, label: node.label, status: "skipped", detail: "Condition did not match" });
          return { workflowId: workflow.id, traceId, status: "succeeded", steps, startedAt, finishedAt: Date.now() };
        }
        steps.push({ nodeId: node.id, label: node.label, status: "succeeded", detail: "Condition matched" });
      } else if (node.type === "ai") {
        steps.push({ nodeId: node.id, label: node.label, status: "blocked", detail: "AI nodes are not part of the read-only workflow executor" });
        return { workflowId: workflow.id, traceId, status: "blocked", steps, startedAt, finishedAt: Date.now() };
      } else if (node.type === "action") {
        const toolName = typeof node.config.toolName === "string" ? node.config.toolName : "";
        const tool = getRuntimeTool(toolName);
        if (!tool) {
          steps.push({ nodeId: node.id, label: node.label, status: "blocked", detail: "Workflow action does not name a registered tool" });
          return { workflowId: workflow.id, traceId, status: "blocked", steps, startedAt, finishedAt: Date.now() };
        }
        const rawArgs = node.config.args && typeof node.config.args === "object" && !Array.isArray(node.config.args)
          ? node.config.args as Record<string, unknown> : {};
        const args = resolveArgs(rawArgs);
        if (tool.risk !== "read") {
          if (toolName !== "write_draft") {
            steps.push({ nodeId: node.id, label: node.label, status: "blocked", detail: "This write action is not supported by the controlled workflow runtime" });
            return { workflowId: workflow.id, traceId, status: "blocked", steps, startedAt, finishedAt: Date.now() };
          }
          const task = await createAgentTask({
            request: `Workflow ${workflow.name}: ${node.label}`,
            traceId,
            status: "waiting_confirmation",
            steps: [{ id: `workflow-step-${node.id}-${startedAt}`, title: node.label, toolName, args, status: "waiting_confirmation", requiresConfirmation: true, idempotencyKey: `${workflow.id}-${node.id}-${startedAt}` }],
          });
          const outcome = await runPendingAgentTask(task.id);
          if (outcome.kind !== "waiting_confirmation") throw new Error("Workflow draft action did not enter confirmation state");
          steps.push({ nodeId: node.id, label: node.label, status: "waiting_confirmation", detail: `Task ${task.id} is waiting for your confirmation` });
          return { workflowId: workflow.id, traceId, status: "waiting_confirmation", confirmationTaskId: task.id, steps, startedAt, finishedAt: Date.now() };
        }
        const result = await executeRuntimeTool(toolName, args, { source: "system-agent", traceId }, `workflow-node-${node.id}`);
        if (result.error) {
          steps.push({ nodeId: node.id, label: node.label, status: "failed", detail: result.content });
          return { workflowId: workflow.id, traceId, status: "failed", steps, startedAt, finishedAt: Date.now() };
        }
        steps.push({ nodeId: node.id, label: node.label, status: "succeeded", detail: result.content.slice(0, 1_000) });
      }
      node = nextNode(workflow, node.id);
    }
    throw new Error("Workflow must reach an end node");
  } catch (error) {
    steps.push({ nodeId: "runtime", label: "Workflow runtime", status: "failed", detail: error instanceof Error ? error.message : String(error) });
    return { workflowId: workflow.id, traceId, status: "failed", steps, startedAt, finishedAt: Date.now() };
  }
}
