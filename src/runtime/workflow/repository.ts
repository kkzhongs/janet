import { getDb } from "@/services/db";
import type { Workflow } from "@/stores/workflowStore";
import type { WorkflowRunResult, WorkflowRunStatus, WorkflowRunStep } from "./executor";

export interface StoredWorkflowRun extends Omit<WorkflowRunResult, "status" | "finishedAt"> {
  status: WorkflowRunStatus;
  finishedAt?: number;
  id: string;
  workflowSnapshot: Workflow;
  currentNodeId?: string;
  context: Record<string, unknown>;
  error?: string;
  updatedAt: number;
}

interface WorkflowRunRow {
  id: string; workflow_id: string; workflow_name: string; workflow_snapshot_json: string;
  trace_id: string; status: WorkflowRunStatus; current_node_id: string | null; context_json: string;
  confirmation_task_id: string | null; error: string | null; started_at: number; finished_at: number | null; updated_at: number;
}

interface WorkflowRunStepRow {
  node_id: string; label: string; status: WorkflowRunStep["status"]; detail: string;
}

function id(): string { return `workflow-run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }
function parse<T>(value: string, fallback: T): T { try { return JSON.parse(value) as T; } catch { return fallback; } }

export async function createWorkflowRun(workflow: Workflow, traceId: string): Promise<StoredWorkflowRun> {
  const db = await getDb();
  const now = Date.now();
  const run: StoredWorkflowRun = {
    id: id(), workflowId: workflow.id, workflowSnapshot: workflow, traceId, status: "running",
    steps: [], context: {}, startedAt: now, updatedAt: now,
  };
  await db.execute(
    `INSERT INTO workflow_run (id, workflow_id, workflow_name, workflow_snapshot_json, trace_id, status, current_node_id, context_json, confirmation_task_id, error, started_at, finished_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,NULL,'{}',NULL,NULL,$7,NULL,$7)`,
    [run.id, workflow.id, workflow.name, JSON.stringify(workflow), traceId, run.status, now],
  );
  return run;
}

export async function appendWorkflowRunStep(runId: string, step: WorkflowRunStep, sequence: number): Promise<void> {
  const db = await getDb(); const timestamp = Date.now();
  await db.execute(
    `INSERT INTO workflow_run_step (id, run_id, node_id, sequence, label, status, detail, output_json, started_at, finished_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,NULL,$8,$8)`,
    [`workflow-run-step-${runId}-${sequence}`, runId, step.nodeId, sequence, step.label, step.status, step.detail, timestamp],
  );
}

export async function finishWorkflowRun(run: StoredWorkflowRun, result: WorkflowRunResult, options: { currentNodeId?: string; context?: Record<string, unknown>; error?: string } = {}): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE workflow_run SET status = $1, current_node_id = $2, context_json = $3, confirmation_task_id = $4, error = $5, finished_at = $6, updated_at = $6 WHERE id = $7`,
    [result.status, options.currentNodeId || null, JSON.stringify(options.context || {}), result.confirmationTaskId || null, options.error || null, result.finishedAt, run.id],
  );
}

export async function getWorkflowRunByConfirmationTaskId(taskId: string): Promise<StoredWorkflowRun | null> {
  const db = await getDb();
  const rows = await db.select<WorkflowRunRow[]>("SELECT * FROM workflow_run WHERE confirmation_task_id = $1 ORDER BY updated_at DESC LIMIT 1", [taskId]);
  if (!rows[0]) return null;
  const row = rows[0];
  const stepRows = await db.select<WorkflowRunStepRow[]>("SELECT node_id, label, status, detail FROM workflow_run_step WHERE run_id = $1 ORDER BY sequence", [row.id]);
  return {
    id: row.id, workflowId: row.workflow_id, workflowSnapshot: parse<Workflow>(row.workflow_snapshot_json, {} as Workflow), traceId: row.trace_id,
    status: row.status, confirmationTaskId: row.confirmation_task_id || undefined, currentNodeId: row.current_node_id || undefined,
    context: parse<Record<string, unknown>>(row.context_json, {}), error: row.error || undefined,
    steps: stepRows.map((step) => ({ nodeId: step.node_id, label: step.label, status: step.status, detail: step.detail })),
    startedAt: row.started_at, finishedAt: row.finished_at || row.updated_at, updatedAt: row.updated_at,
  };
}

export async function resumeWorkflowRun(run: StoredWorkflowRun, context: Record<string, unknown>): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.execute(
    "UPDATE workflow_run SET status = 'running', context_json = $1, error = NULL, finished_at = NULL, updated_at = $2 WHERE id = $3",
    [JSON.stringify(context), now, run.id],
  );
}

export async function listWorkflowRuns(workflowId: string, limit = 20): Promise<StoredWorkflowRun[]> {
  const db = await getDb();
  const rows = await db.select<WorkflowRunRow[]>("SELECT * FROM workflow_run WHERE workflow_id = $1 ORDER BY started_at DESC LIMIT $2", [workflowId, limit]);
  return Promise.all(rows.map(async (row) => {
    const stepRows = await db.select<WorkflowRunStepRow[]>("SELECT node_id, label, status, detail FROM workflow_run_step WHERE run_id = $1 ORDER BY sequence", [row.id]);
    return {
      id: row.id, workflowId: row.workflow_id, workflowSnapshot: parse<Workflow>(row.workflow_snapshot_json, {} as Workflow), traceId: row.trace_id,
      status: row.status, confirmationTaskId: row.confirmation_task_id || undefined,
      currentNodeId: row.current_node_id || undefined, context: parse<Record<string, unknown>>(row.context_json, {}), error: row.error || undefined,
      steps: stepRows.map((step) => ({ nodeId: step.node_id, label: step.label, status: step.status, detail: step.detail })),
      startedAt: row.started_at, finishedAt: row.finished_at || row.updated_at, updatedAt: row.updated_at,
    };
  }));
}
