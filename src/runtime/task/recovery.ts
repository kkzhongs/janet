import { listRecoverableAgentTasks, updateAgentTaskStatus, updateAgentTaskStep } from "./service";

export interface AgentTaskRecoverySummary {
  pausedInterrupted: number;
  preservedWaitingConfirmation: number;
}

/**
 * Startup recovery never resumes work automatically. It preserves successful
 * steps and converts only interrupted in-flight work into a visible paused
 * state that the user can inspect and explicitly retry.
 */
export async function recoverAgentTasksAfterRestart(): Promise<AgentTaskRecoverySummary> {
  const tasks = await listRecoverableAgentTasks();
  let pausedInterrupted = 0;
  let preservedWaitingConfirmation = 0;
  for (const task of tasks) {
    if (task.status === "waiting_confirmation" || task.status === "paused") {
      if (task.status === "waiting_confirmation") preservedWaitingConfirmation += 1;
      continue;
    }
    const runningStep = task.steps.find((step) => step.status === "running");
    if (runningStep) {
      await updateAgentTaskStep(runningStep.id, "failed", {
        error: "Interrupted by application restart; no automatic retry was performed.",
        finishedAt: Date.now(),
      });
    }
    await updateAgentTaskStatus(task.id, "paused", {
      currentStepIndex: runningStep?.sequence ?? task.currentStepIndex ?? null,
      result: { recovery: "interrupted_by_restart", automaticRetry: false },
    });
    pausedInterrupted += 1;
  }
  return { pausedInterrupted, preservedWaitingConfirmation };
}
