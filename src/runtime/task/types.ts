export type AgentTaskStatus =
  | "draft"
  | "planning"
  | "waiting_confirmation"
  | "running"
  | "paused"
  | "succeeded"
  | "failed"
  | "cancelled";

export type AgentTaskStepStatus =
  | "pending"
  | "waiting_confirmation"
  | "running"
  | "succeeded"
  | "failed"
  | "skipped";

export type AgentTaskAttemptStatus = "running" | "succeeded" | "failed" | "timed_out" | "cancelled";
export type AgentConfirmationDecision = "pending" | "approved" | "rejected" | "expired";

export interface AgentTaskStep {
  id: string;
  taskId: string;
  sequence: number;
  title: string;
  toolName?: string;
  args?: Record<string, unknown>;
  status: AgentTaskStepStatus;
  requiresConfirmation: boolean;
  idempotencyKey?: string;
  result?: unknown;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
}

export interface AgentTask {
  id: string;
  conversationId?: string;
  request: string;
  status: AgentTaskStatus;
  traceId: string;
  currentStepIndex?: number;
  result?: unknown;
  createdAt: number;
  updatedAt: number;
  steps: AgentTaskStep[];
}

export interface CreateAgentTaskInput {
  id?: string;
  conversationId?: string;
  request: string;
  traceId?: string;
  status?: AgentTaskStatus;
  steps?: Array<Omit<AgentTaskStep, "taskId" | "sequence">>;
}

/** A validated plan has not run any tool yet. */
export interface PlannedAgentTaskStep {
  title: string;
  toolName: string;
  args: Record<string, unknown>;
  requiresConfirmation: boolean;
}

export interface AgentTaskPlan {
  steps: PlannedAgentTaskStep[];
  clarification?: string;
}

export interface AgentTaskAttempt {
  id: string;
  taskId: string;
  stepId?: string;
  traceId: string;
  toolName?: string;
  args?: Record<string, unknown>;
  status: AgentTaskAttemptStatus;
  resultPreview?: string;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}

export interface AgentTaskConfirmation {
  id: string;
  taskId: string;
  stepId: string;
  traceId: string;
  decision: AgentConfirmationDecision;
  preview: string;
  requestedAt: number;
  decidedAt?: number;
}

export type AgentTaskRunOutcome =
  | { kind: "succeeded"; task: AgentTask; completedSteps: AgentTaskStep[] }
  | { kind: "waiting_confirmation"; task: AgentTask; step: AgentTaskStep; confirmation: AgentTaskConfirmation }
  | { kind: "paused"; task: AgentTask; step: AgentTaskStep; error: string };

export const TERMINAL_AGENT_TASK_STATUSES: AgentTaskStatus[] = [
  "succeeded",
  "failed",
  "cancelled",
];

export function isTerminalAgentTaskStatus(status: AgentTaskStatus): boolean {
  return TERMINAL_AGENT_TASK_STATUSES.includes(status);
}
