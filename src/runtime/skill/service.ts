import { getDb } from "@/services/db";
import type { SkillInvocation } from "./runtime";

export type SkillRunStatus = "running" | "succeeded" | "failed";

export interface SkillRun {
  id: string;
  skillId: string;
  skillName: string;
  skillVersion: string;
  conversationId?: string;
  traceId: string;
  request: string;
  allowedTools: string[];
  status: SkillRunStatus;
  resultPreview?: string;
  validationError?: string;
  startedAt: number;
  finishedAt?: number;
}

function id(): string { return `skill-run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }

export async function startSkillRun(invocation: SkillInvocation, conversationId: string, traceId: string): Promise<SkillRun> {
  const db = await getDb();
  const run: SkillRun = {
    id: id(), skillId: invocation.skill.id, skillName: invocation.skill.name, skillVersion: invocation.skill.version,
    conversationId, traceId, request: invocation.request, allowedTools: invocation.allowedToolNames, status: "running", startedAt: Date.now(),
  };
  await db.execute(
    `INSERT INTO skill_run (id, skill_id, skill_name, skill_version, conversation_id, trace_id, request, allowed_tools_json, status, result_preview, validation_error, started_at, finished_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL,NULL,$10,NULL)`,
    [run.id, run.skillId, run.skillName, run.skillVersion, run.conversationId || null, run.traceId, run.request, JSON.stringify(run.allowedTools), run.status, run.startedAt],
  );
  return run;
}

export async function finishSkillRun(run: SkillRun, status: Exclude<SkillRunStatus, "running">, result: string, validationError?: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE skill_run SET status = $1, result_preview = $2, validation_error = $3, finished_at = $4 WHERE id = $5",
    [status, result.slice(0, 2_000), validationError || null, Date.now(), run.id],
  );
}
