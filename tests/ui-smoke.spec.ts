import { expect, test } from "@playwright/test";

test.describe("Janet frontend smoke", () => {
  test("renders chat and the agent task/workflow routes without browser-console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.addInitScript(() => {
      let callbackId = 0;
      const callbacks = new Map<number, (value: unknown) => void>();
      (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {
        callbacks,
        transformCallback: (callback: (value: unknown) => void) => { callbackId += 1; callbacks.set(callbackId, callback); return callbackId; },
        unregisterCallback: (id: number) => callbacks.delete(id),
        invoke: async () => null,
        convertFileSrc: (path: string) => path,
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
        plugins: { path: { sep: "\\", delimiter: ";" } },
      };
      (window as Window & { __TAURI_EVENT_PLUGIN_INTERNALS__?: unknown }).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
        unregisterListener: () => undefined,
      };
    });

    await page.goto("/#/");
    await expect(page.getByPlaceholder("给Janet发消息...")).toBeVisible();

    await page.goto("/#/agent-tasks");
    await expect(page.getByRole("heading", { name: "智能体任务" })).toBeVisible();

    await page.goto("/#/workflows");
    await expect(page.getByRole("heading", { name: "工作流", exact: true })).toBeVisible();

    expect(errors).toEqual([]);
  });
});
