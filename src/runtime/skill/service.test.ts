import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getDb: vi.fn(), execute: vi.fn() }));
vi.mock("@/services/db", () => ({ getDb: mocks.getDb }));
import { finishSkillRun, startSkillRun } from "./service";

describe("skill run audit", () => {
  beforeEach(() => {
    mocks.execute.mockReset();
    mocks.getDb.mockResolvedValue({ execute: mocks.execute });
  });

  it("persists the manifest-bound invocation and final validation result", async () => {
    const invocation = { skill: { id: "workspace-inspector", name: "工作区检查", version: "1.0" }, request: "列出文件", allowedToolNames: ["list_dir"], manifest: {} } as never;
    const run = await startSkillRun(invocation, "conversation-1", "trace-1");
    await finishSkillRun(run, "succeeded", "hello.md", undefined);
    expect(mocks.execute).toHaveBeenNthCalledWith(1, expect.stringContaining("INSERT INTO skill_run"), expect.arrayContaining(["workspace-inspector", "工作区检查", "1.0", "conversation-1", "trace-1", "列出文件", "running"]));
    expect(mocks.execute).toHaveBeenNthCalledWith(2, expect.stringContaining("UPDATE skill_run SET status"), expect.arrayContaining(["succeeded", "hello.md", run.id]));
  });
});
