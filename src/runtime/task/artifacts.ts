import { listAgentTasks } from "./service";

export interface AgentArtifact {
  taskId: string;
  stepId: string;
  path: string;
  createdAt?: number;
}

/** Derive artifacts from authoritative completed task steps; do not duplicate state. */
export async function listAgentArtifacts(): Promise<AgentArtifact[]> {
  const tasks = await listAgentTasks();
  return tasks.flatMap((task) => task.steps.flatMap((step) => {
    const path = ["write_draft", "create_daily_report"].includes(step.toolName || "") && step.status === "succeeded" && typeof step.args?.path === "string"
      ? step.args.path : undefined;
    return path ? [{ taskId: task.id, stepId: step.id, path, createdAt: step.finishedAt }] : [];
  }));
}
