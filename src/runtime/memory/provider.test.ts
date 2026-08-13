import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getActiveMemoryProviderId,
  prefetchProviderMemory,
  registerMemoryProvider,
  setActiveMemoryProvider,
  syncMemoryProviderTurn,
} from "./provider";

describe("memory provider lifecycle", () => {
  afterEach(async () => {
    await setActiveMemoryProvider("off");
  });

  it("keeps providers opt-in and runs Hermes-compatible hooks", async () => {
    const prefetch = vi.fn().mockResolvedValue("provider context");
    const syncTurn = vi.fn().mockResolvedValue(undefined);
    const shutdown = vi.fn().mockResolvedValue(undefined);
    registerMemoryProvider({ id: "test-provider", displayName: "Test provider", prefetch, syncTurn, shutdown });

    expect(getActiveMemoryProviderId()).toBe("off");
    await setActiveMemoryProvider("test-provider");
    await expect(prefetchProviderMemory("old project", "conversation-1")).resolves.toBe("provider context");
    await syncMemoryProviderTurn({ conversationId: "conversation-1", messages: [{ role: "user", content: "hello" }] });
    await setActiveMemoryProvider("off");

    expect(prefetch).toHaveBeenCalledWith("old project", "conversation-1");
    expect(syncTurn).toHaveBeenCalledOnce();
    expect(shutdown).toHaveBeenCalledOnce();
  });
});
