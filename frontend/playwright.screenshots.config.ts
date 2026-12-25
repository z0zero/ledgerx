import { defineConfig, devices } from "@playwright/test";

/** Takes the acceptance screenshots in docs/uat from the running application: npm run screenshots */
export default defineConfig({
  testDir: "e2e/screenshots",
  fullyParallel: true,
  workers: 3,
  reporter: "list",
  use: { baseURL: process.env.LEDGERX_URL ?? "http://localhost:3000" },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1024 }, deviceScaleFactor: 2 },
    },
    { name: "mobile", use: { ...devices["Pixel 7"], deviceScaleFactor: 2 } },
  ],
});
