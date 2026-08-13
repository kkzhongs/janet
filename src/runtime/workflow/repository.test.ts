import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getDb: vi.fn(), execute: vi.fn(), select: vi.fn() }));
vi.mock("@/services/db", () => ({ getDb: mocks.getDb }));

import { appendWorkflowRunStep, createWorkflowRun, finishWorkflowRun, listWorkflowRuns } from "./repository";

const workflow = {
  id: "workflow-1", name: "系统信息", description: "", active: true, createdAt: 1, updatedAt: 1,
  nodes: [], edges: [],
};

describe("workflow run repository", () => {
  beforeEach(() => {
    mocks.execute.mockReset();
    mocks.select.mockReset();
    mocks.getDb.mockResolvedValue({ execute: mocks.execute, select: mocks.select });
  });

  it("creates a running archive and persists every completed step", async () => {
    const run = await createWorkflowRun(workflow, "trace-1");
    await appendWorkflowRunStep(run.id, { nodeId: "node-1", label: "读取", status: "succeeded", detail: "完成" }, 0);
    await finishWorkflowRun(run, {
      workflowId: workflow.id, traceId: "trace-1", status: "succeeded", steps: [], startedAt: run.startedAt, finishedAt: run.startedAt + 1,
    }, { currentNodeId: "node-1" });

    expect(mocks.execute).toHaveBeenNthCalledWith(1, expect.stringContaining("INSERT INTO workflow_run"), expect.arrayContaining([run.id, workflow.id, workflow.name, "trace-1", "running"]));
    expect(mocks.execute).toHaveBeenNthCalledWith(2, expect.stringContaining("INSERT INTO workflow_run_step"), expect.arrayContaining([run.id, "node-1", 0, "读取", "succeeded"]));
    expect(mocks.execute).toHaveBeenNthCalledWith(3, expect.stringContaining("UPDATE workflow_run SET status"), expect.arrayContaining(["succeeded", "node-1", run.id]));
  });

  it("restores runs and their node details in newest-first order", async () => {
    mocks.select
      .mockResolvedValueOnce([{ id: "run-1", workflow_id: workflow.id, workflow_name: workflow.name, workflow_snapshot_json: JSON.stringify(workflow), trace_id: "trace-1", status: "succeeded", current_node_id: "end", context_json: "{}", confirmation_task_id: null, error: null, started_at: 10, finished_at: 20, updated_at: 20 }])
      .mockResolvedValueOnce([{ node_id: "end", label: "结束", status: "succeeded", detail: "完成" }]);

    await expect(listWorkflowRuns(workflow.id)).resolves.toEqual([expect.objectContaining({ id: "run-1", status: "succeeded", steps: [{ nodeId: "end", label: "结束", status: "succeeded", detail: "完成" }] })]);
  });
});
