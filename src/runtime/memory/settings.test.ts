import { describe, expect, it } from "vitest";
import { shouldInjectLongTermMemory, shouldSyncAutomaticMemory } from "./settings";

describe("memory runtime settings", () => {
  it("does not inject long-term memory when semantic memory is disabled", () => {
    expect(shouldInjectLongTermMemory({ autoMemory: true, semanticMemory: false })).toBe(false);
    expect(shouldInjectLongTermMemory({ autoMemory: false, semanticMemory: true })).toBe(true);
  });

  it("does not sync a completed turn when automatic memory is disabled", () => {
    expect(shouldSyncAutomaticMemory({ autoMemory: false, semanticMemory: true })).toBe(false);
    expect(shouldSyncAutomaticMemory({ autoMemory: true, semanticMemory: false })).toBe(true);
  });
});
