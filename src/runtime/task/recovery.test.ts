import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listRecoverableAgentTasks: vi.fn(), updateAgentTaskStatus: vi.fn(), updateAgentTaskStep: vi.fn() }));
vi.mock("./service", () => ({ listRecoverableAgentTasks: mocks.listRecoverableAgentTasks, updateAgentTaskStatus: mocks.updateAgentTaskStatus, updateAgentTaskStep: mocks.updateAgentTaskStep }));
import { recoverAgentTasksAfterRestart } from "./recovery";

describe("Agent task startup recovery", () => {
  beforeEach(() => { Object.values(mocks).forEach((mock) => mock.mockReset().mockResolvedValue(undefined)); });
  it("pauses interrupted running tasks without replaying completed steps", async () => {
    mocks.listRecoverableAgentTasks.mockResolvedValue([
      { id: "running", status: "running", currentStepIndex: 1, steps: [{ id: "done", status: "succeeded", sequence: 0 }, { id: "active", status: "running", sequence: 1 }] },
      { id: "waiting", status: "waiting_confirmation", steps: [] },
    ]);
    const summary = await recoverAgentTasksAfterRestart();
    expect(summary).toEqual({ pausedInterrupted: 1, preservedWaitingConfirmation: 1 });
    expect(mocks.updateAgentTaskStep).toHaveBeenCalledWith("active", "failed", expect.objectContaining({ error: expect.stringContaining("restart") }));
    expect(mocks.updateAgentTaskStatus).toHaveBeenCalledWith("running", "paused", expect.objectContaining({ currentStepIndex: 1 }));
  });
});
