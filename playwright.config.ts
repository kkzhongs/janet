import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  use: {
    baseURL: "http://localhost:1420",
    headless: true,
    screenshot: "only-on-failure",
    contextOptions: {
      // Janet is a Tauri desktop app. Browser UI smoke tests intentionally use
      // no-op IPC so routes can render without a native WebView host.
      javaScriptEnabled: true,
    },
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:1420",
    reuseExistingServer: true,
    timeout: 30_000,
  },
  projects: [{
    name: "edge-ui",
    use: {
      browserName: "chromium",
      channel: undefined,
      launchOptions: {
        executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
      },
    },
  }],
});
