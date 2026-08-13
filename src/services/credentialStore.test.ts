import { describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import {
  loadVisionApiKeyCredential,
  loadWanxApiKeyCredential,
  saveVisionApiKeyCredential,
  saveWanxApiKeyCredential,
} from "./credentialStore";

describe("credential store", () => {
  it("uses dedicated operating-system credential entries for vision and Wanx keys", async () => {
    invoke.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined).mockResolvedValueOnce("vision-key").mockResolvedValueOnce("wanx-key");

    await saveVisionApiKeyCredential("vision-key");
    await saveWanxApiKeyCredential("wanx-key");
    await expect(loadVisionApiKeyCredential()).resolves.toBe("vision-key");
    await expect(loadWanxApiKeyCredential()).resolves.toBe("wanx-key");

    expect(invoke).toHaveBeenNthCalledWith(1, "save_credential", { name: "vision-api-key", value: "vision-key" });
    expect(invoke).toHaveBeenNthCalledWith(2, "save_credential", { name: "wanx-api-key", value: "wanx-key" });
    expect(invoke).toHaveBeenNthCalledWith(3, "load_credential", { name: "vision-api-key" });
    expect(invoke).toHaveBeenNthCalledWith(4, "load_credential", { name: "wanx-api-key" });
  });
});
