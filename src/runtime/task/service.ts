import { getDb } from "@/services/db";
import type {
  AgentConfirmationDecision,
  AgentTask,
  AgentTaskAttempt,
  AgentTaskAttemptStatus,
  AgentTaskConfirmation,
  AgentTaskStatus,
  AgentTaskStep,
  AgentTaskStepStatus,
  AgentTaskPlan,
  CreateAgentTaskInput,
} from "./types";

interface AgentTaskRow {
  id: string;
  conversation_id: string | null;
  request: string;
  status: AgentTaskStatus;
  trace_id: string;
  current_step_index: number | null;
  result_json: string | null;
  created_at: number;
  updated_at: number;
}

interface AgentTaskStepRow {
  id: string;
  task_id: string;
  sequence: number;
  title: string;
  tool_name: string | null;
  args_json: string | null;
  status: AgentTaskStepStatus;
  requires_confirmation: number;
  idempotency_key: string | null;
  result_json: string | null;
  error: string | null;
  started_at: number | null;
  finished_at: number | null;
}

function id(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function parseJson(value: string | null): unknown | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function toTaskStep(row: AgentTaskStepRow): AgentTaskStep {
  return {
    id: row.id,
    taskId: row.task_id,
    sequence: row.sequence,
    title: row.title,
    toolName: row.tool_name || undefined,
    args: parseJson(row.args_json) as Record<string, unknown> | undefined,
    status: row.status,
    requiresConfirmation: row.requires_confirmation === 1,
    idempotencyKey: row.idempotency_key || undefined,
    result: parseJson(row.result_json),
    error: row.error || undefined,
    startedAt: row.started_at || undefined,
    finishedAt: row.finished_at || undefined,
  };
}

export async function createAgentTask(input: CreateAgentTaskInput): Promise<AgentTask> {
  const db = await getDb();
  const now = Date.now();
  const taskId = input.id || id("task");
  const traceId = input.traceId || id("trace");
  const status = input.status || "draft";
  const steps = (input.steps || []).map((step, sequence) => ({
    ...step,
    taskId,
    sequence,
  }));

  await db.execute(
    `INSERT INTO agent_task
      (id, conversation_id, request, status, plan_json, trace_id, current_step_index, result_json, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NULL, NULL, $7, $8)`,
    [taskId, input.conversationId || null, input.request, status, JSON.stringify(steps), traceId, now, now]
  );

  for (const step of steps) {
    await db.execute(
      `INSERT INTO agent_task_step
        (id, task_id, sequence, title, tool_name, args_json, status, requires_confirmation, idempotency_key, result_json, error, started_at, finished_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, NULL, NULL, NULL)`,
      [
        step.id,
        taskId,
        step.sequence,
        step.title,
        step.toolName || null,
        step.args ? JSON.stringify(step.args) : null,
        step.status,
        step.requiresConfirmation ? 1 : 0,
        step.idempotencyKey || null,
      ]
    );
  }

  return {
    id: taskId,
    conversationId: input.conversationId,
    request: input.request,
    status,
    traceId,
    createdAt: now,
    updatedAt: now,
    steps,
  };
}

export async function getAgentTask(taskId: string): Promise<AgentTask | null> {
  const db = await getDb();
  const tasks = await db.select<AgentTaskRow[]>("SELECT * FROM agent_task WHERE id = $1 LIMIT 1", [taskId]);
  const task = tasks[0];
  if (!task) return null;

  const stepRows = await db.select<AgentTaskStepRow[]>(
    "SELECT * FROM agent_task_step WHERE task_id = $1 ORDER BY sequence ASC",
    [taskId]
  );
  return {
    id: task.id,
    conversationId: task.conversation_id || undefined,
    request: task.request,
    status: task.status,
    traceId: task.trace_id,
    currentStepIndex: task.current_step_index ?? undefined,
    result: parseJson(task.result_json),
    createdAt: task.created_at,
    updatedAt: task.updated_at,
    steps: stepRows.map(toTaskStep),
  };
}

export async function listAgentTasks(limit: number = 50): Promise<AgentTask[]> {
  const db = await getDb();
  const rows = await db.select<AgentTaskRow[]>(
    "SELECT * FROM agent_task ORDER BY updated_at DESC LIMIT $1",
    [limit]
  );
  return Promise.all(rows.map((row) => getAgentTask(row.id))).then((tasks) =>
    tasks.filter((task): task is AgentTask => task !== null)
  );
}

export async function updateAgentTaskStatus(
  taskId: string,
  status: AgentTaskStatus,
  options: { currentStepIndex?: number | null; result?: unknown } = {}
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE agent_task
     SET status = $1, current_step_index = $2, result_json = $3, updated_at = $4
     WHERE id = $5`,
    [
      status,
      options.currentStepIndex ?? null,
      options.result === undefined ? null : JSON.stringify(options.result),
      Date.now(),
      taskId,
    ]
  );
}

/**
 * Replaces the draft plan before execution begins. The task remains authoritative
 * in SQLite; model output is never treated as task state until this succeeds.
 */
export async function saveAgentTaskPlan(task: AgentTask, plan: AgentTaskPlan): Promise<AgentTask> {
  if (task.status !== "draft" && task.status !== "planning") {
    throw new Error(`Cannot save a plan for task in status: ${task.status}`);
  }

  const db = await getDb();
  const now = Date.now();
  const steps: AgentTaskStep[] = plan.steps.map((step, sequence) => ({
    id: id("step"),
    taskId: task.id,
    sequence,
    title: step.title,
    toolName: step.toolName,
    args: step.args,
    status: step.requiresConfirmation ? "waiting_confirmation" : "pending",
    requiresConfirmation: step.requiresConfirmation,
    idempotencyKey: step.requiresConfirmation ? `${task.id}-step-${sequence}` : undefined,
  }));

  await db.execute("DELETE FROM agent_task_step WHERE task_id = $1", [task.id]);
  for (const step of steps) {
    await db.execute(
      `INSERT INTO agent_task_step
        (id, task_id, sequence, title, tool_name, args_json, status, requires_confirmation, idempotency_key, result_json, error, started_at, finished_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, NULL, NULL, NULL)`,
      [
        step.id,
        task.id,
        step.sequence,
        step.title,
        step.toolName,
        JSON.stringify(step.args),
        step.status,
        step.requiresConfirmation ? 1 : 0,
        step.idempotencyKey || null,
      ]
    );
  }
  await db.execute(
    `UPDATE agent_task
     SET status = 'waiting_confirmation', plan_json = $1, current_step_index = NULL, result_json = NULL, updated_at = $2
     WHERE id = $3`,
    [JSON.stringify(plan), now, task.id]
  );

  return { ...task, status: "waiting_confirmation", updatedAt: now, currentStepIndex: undefined, result: undefined, steps };
}

export async function updateAgentTaskStep(
  stepId: string,
  status: AgentTaskStepStatus,
  options: { result?: unknown; error?: string; startedAt?: number; finishedAt?: number } = {}
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE agent_task_step
     SET status = $1, result_json = $2, error = $3, started_at = $4, finished_at = $5
     WHERE id = $6`,
    [
      status,
      options.result === undefined ? null : JSON.stringify(options.result),
      options.error || null,
      options.startedAt || null,
      options.finishedAt || null,
      stepId,
    ]
  );
}

export async function addAgentTaskAttempt(attempt: AgentTaskAttempt): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO agent_task_attempt
      (id, task_id, step_id, trace_id, tool_name, args_json, status, result_preview, error, started_at, finished_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      attempt.id,
      attempt.taskId,
      attempt.stepId || null,
      attempt.traceId,
      attempt.toolName || null,
      attempt.args ? JSON.stringify(attempt.args) : null,
      attempt.status,
      attempt.resultPreview || null,
      attempt.error || null,
      attempt.startedAt,
      attempt.finishedAt || null,
    ]
  );
}

export async function addAgentTaskConfirmation(confirmation: AgentTaskConfirmation): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO agent_task_confirmation
      (id, task_id, step_id, trace_id, decision, preview, requested_at, decided_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      confirmation.id,
      confirmation.taskId,
      confirmation.stepId,
      confirmation.traceId,
      confirmation.decision,
      confirmation.preview,
      confirmation.requestedAt,
      confirmation.decidedAt || null,
    ]
  );
}

export async function findPendingAgentTaskConfirmation(
  taskId: string,
  stepId: string
): Promise<AgentTaskConfirmation | null> {
  const db = await getDb();
  const rows = await db.select<Array<{
    id: string; task_id: string; step_id: string; trace_id: string; decision: AgentConfirmationDecision;
    preview: string; requested_at: number; decided_at: number | null;
  }>>(
    `SELECT * FROM agent_task_confirmation
     WHERE task_id = $1 AND step_id = $2 AND decision = 'pending'
     ORDER BY requested_at DESC LIMIT 1`,
    [taskId, stepId]
  );
  const confirmation = rows[0];
  if (!confirmation) return null;
  return {
    id: confirmation.id,
    taskId: confirmation.task_id,
    stepId: confirmation.step_id,
    traceId: confirmation.trace_id,
    decision: confirmation.decision,
    preview: confirmation.preview,
    requestedAt: confirmation.requested_at,
    decidedAt: confirmation.decided_at || undefined,
  };
}

export async function getAgentTaskConfirmation(confirmationId: string): Promise<AgentTaskConfirmation | null> {
  const db = await getDb();
  const rows = await db.select<Array<{
    id: string; task_id: string; step_id: string; trace_id: string; decision: AgentConfirmationDecision;
    preview: string; requested_at: number; decided_at: number | null;
  }>>("SELECT * FROM agent_task_confirmation WHERE id = $1 LIMIT 1", [confirmationId]);
  const confirmation = rows[0];
  if (!confirmation) return null;
  return {
    id: confirmation.id, taskId: confirmation.task_id, stepId: confirmation.step_id,
    traceId: confirmation.trace_id, decision: confirmation.decision, preview: confirmation.preview,
    requestedAt: confirmation.requested_at, decidedAt: confirmation.decided_at || undefined,
  };
}

export async function decideAgentTaskConfirmation(
  confirmationId: string,
  decision: Exclude<AgentConfirmationDecision, "pending">
): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE agent_task_confirmation SET decision = $1, decided_at = $2 WHERE id = $3",
    [decision, Date.now(), confirmationId]
  );
}

export async function listRecoverableAgentTasks(): Promise<AgentTask[]> {
  const db = await getDb();
  const rows = await db.select<AgentTaskRow[]>(
    `SELECT * FROM agent_task
     WHERE status IN ('planning', 'waiting_confirmation', 'running', 'paused')
     ORDER BY updated_at ASC`
  );
  return Promise.all(rows.map((row) => getAgentTask(row.id))).then((tasks) =>
    tasks.filter((task): task is AgentTask => task !== null)
  );
}

export type { AgentTaskAttemptStatus };
