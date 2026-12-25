import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.LEDGERX_URL ?? "http://localhost:3000";

const WEB_SERVER = "**/web-server.spec.ts";
const SCREENSHOTS = "**/screenshots/**";

/** Runs against the complete application, for example started with `docker compose up --build`. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // Long enough to wait for a demo session, see `visit`.
  timeout: 60_000,
  // More would get in each other's way, because one address may run two simulations at a time.
  workers: 3,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      testIgnore: [WEB_SERVER, SCREENSHOTS],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1024 } },
    },
    { name: "mobile", testIgnore: [WEB_SERVER, SCREENSHOTS], use: { ...devices["Pixel 7"] } },
    // Comes last, because all tests share the limits of one address.
    { name: "web server", testMatch: WEB_SERVER, dependencies: ["desktop", "mobile"] },
  ],
});
