import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, getDb } = vi.hoisted(() => {
  const db = {
    execute: vi.fn(),
    select: vi.fn(),
  };
  return {
    db,
    getDb: vi.fn().mockResolvedValue(db),
  };
});

vi.mock("@/services/db", () => ({ getDb }));

import { createAgentTask, getAgentTask, saveAgentTaskPlan } from "./service";
import { isTerminalAgentTaskStatus } from "./types";

describe("Agent task persistence", () => {
  beforeEach(() => {
    db.execute.mockReset().mockResolvedValue({ rowsAffected: 1 });
    db.select.mockReset();
    getDb.mockClear();
  });

  it("persists an authoritative task and ordered steps", async () => {
    const task = await createAgentTask({
      id: "task-1",
      conversationId: "conversation-1",
      request: "Summarize this folder",
      traceId: "trace-1",
      status: "planning",
      steps: [
        {
          id: "step-1",
          title: "List files",
          toolName: "list_dir",
          args: { path: "docs" },
          status: "pending",
          requiresConfirmation: false,
        },
        {
          id: "step-2",
          title: "Create draft",
          toolName: "write_file",
          args: { path: "summary.md", content: "draft" },
          status: "waiting_confirmation",
          requiresConfirmation: true,
          idempotencyKey: "task-1-step-2",
        },
      ],
    });

    expect(task.id).toBe("task-1");
    expect(task.steps.map((step) => step.sequence)).toEqual([0, 1]);
    expect(db.execute).toHaveBeenCalledTimes(3);
    expect(db.execute.mock.calls[0][0]).toContain("INSERT INTO agent_task");
    expect(db.execute.mock.calls[1][1]).toEqual(expect.arrayContaining([
      "step-1",
      "task-1",
      0,
      "list_dir",
      JSON.stringify({ path: "docs" }),
    ]));
    expect(db.execute.mock.calls[2][1]).toEqual(expect.arrayContaining([
      "step-2",
      "task-1",
      1,
      "task-1-step-2",
    ]));
  });

  it("rehydrates task state and structured step data", async () => {
    db.select
      .mockResolvedValueOnce([{
        id: "task-1",
        conversation_id: "conversation-1",
        request: "Summarize this folder",
        status: "paused",
        trace_id: "trace-1",
        current_step_index: 1,
        result_json: JSON.stringify({ partial: true }),
        created_at: 100,
        updated_at: 200,
      }])
      .mockResolvedValueOnce([{
        id: "step-1",
        task_id: "task-1",
        sequence: 0,
        title: "List files",
        tool_name: "list_dir",
        args_json: JSON.stringify({ path: "docs" }),
        status: "succeeded",
        requires_confirmation: 0,
        idempotency_key: null,
        result_json: JSON.stringify(["a.md"]),
        error: null,
        started_at: 110,
        finished_at: 120,
      }]);

    const task = await getAgentTask("task-1");

    expect(task).toMatchObject({
      id: "task-1",
      status: "paused",
      currentStepIndex: 1,
      result: { partial: true },
    });
    expect(task?.steps[0]).toMatchObject({
      taskId: "task-1",
      toolName: "list_dir",
      args: { path: "docs" },
      result: ["a.md"],
    });
  });

  it("identifies only completed, failed, and cancelled tasks as terminal", () => {
    expect(isTerminalAgentTaskStatus("succeeded")).toBe(true);
    expect(isTerminalAgentTaskStatus("failed")).toBe(true);
    expect(isTerminalAgentTaskStatus("cancelled")).toBe(true);
    expect(isTerminalAgentTaskStatus("running")).toBe(false);
  });

  it("replaces a draft plan and leaves it waiting for confirmation without execution", async () => {
    const task = { id: "task-1", request: "Organize files", status: "planning" as const, traceId: "trace-1", createdAt: 100, updatedAt: 100, steps: [] };
    const saved = await saveAgentTaskPlan(task, { steps: [{ title: "Create a draft", toolName: "write_file", args: { path: "draft.md", content: "x" }, requiresConfirmation: true }] });
    expect(saved.status).toBe("waiting_confirmation");
    expect(saved.steps[0]).toMatchObject({ status: "waiting_confirmation", idempotencyKey: "task-1-step-0" });
    expect(db.execute.mock.calls[0][0]).toContain("DELETE FROM agent_task_step");
    expect(db.execute.mock.calls[2][0]).toContain("SET status = 'waiting_confirmation'");
  });
});
