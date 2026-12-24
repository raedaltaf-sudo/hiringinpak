import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://127.0.0.1:3000", trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
  ],
  // Tests the built app, which is what people get. Run "pnpm build" first.
  webServer: [
    { command: "pnpm start", url: "http://127.0.0.1:3000", reuseExistingServer: !process.env.CI },
    // The same app set to use the browser's own speech.
    { command: "pnpm start", env: { PORT: "3001", VOICE_PROVIDER: "browser" }, url: "http://127.0.0.1:3001", reuseExistingServer: !process.env.CI },
  ],
});
