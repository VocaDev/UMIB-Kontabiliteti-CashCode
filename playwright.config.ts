import { defineConfig, devices } from "@playwright/test";
import { APP_URL } from "./e2e/environment";

export default defineConfig({
  testDir: "./e2e/flows",
  globalSetup: "./e2e/global-setup",
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  timeout: 45_000,
  outputDir: ".next/e2e-results",
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: APP_URL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
