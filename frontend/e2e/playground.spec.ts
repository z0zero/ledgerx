import { expect, test, type Page } from "@playwright/test";
import { allChecksPassed, choose, panel, visit } from "./support";

async function run(page: Page) {
  await page.getByRole("button", { name: "Run simulation" }).click();
}

test("50 competing transfers: the prediction and the result agree", async ({ page }) => {
  await visit(page, "/playground");
  await page.getByRole("button", { name: "Configure" }).click();
  const configuration = panel(page, "Configure");
  await configuration.getByRole("textbox", { name: "Starting balance" }).fill("100000");
  await configuration.getByRole("textbox", { name: "Amount per request" }).fill("10000");
  await configuration.getByRole("spinbutton", { name: "Concurrent requests" }).fill("50");
  await expect(configuration.getByRole("textbox", { name: "Starting balance" })).toHaveValue("100.000");

  await expect(page.getByText("Rp500.000")).toHaveCount(1);
  await expect(page.getByText("10 funded")).toHaveCount(1);
  await expect(page.getByText("40 declined")).toHaveCount(1);

  await configuration.getByRole("button", { name: "Run simulation" }).click();

  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  await expect(page.getByText(allChecksPassed)).toBeVisible();
  await expect(page.getByRole("radio", { name: "All 50" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Declined 40" })).toBeVisible();
  await page.getByRole("radio", { name: "Completed 10" }).click();
  await page.getByRole("button", { name: "Show all 10 requests" }).click();
  await expect(
    page.getByRole("table", { name: "Request details" }).getByRole("row", { name: /Completed/ }),
  ).toHaveCount(10);

  // The result belongs to the URL, so it survives a reload.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
});

test("a double click starts one run and shows its result", async ({ page }) => {
  await visit(page, "/playground");
  // Once the page has settled, the second click follows the first within a few milliseconds.
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Run simulation" }).dblclick();

  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  await expect(page.getByText("Simulation in progress")).toBeHidden();
});

test("going back while a result is replayed shows the final balances of the earlier run", async ({
  page,
}) => {
  await visit(page, "/playground");
  await run(page);
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  const earlierRun = page.url();

  await page.getByRole("button", { name: "Run again" }).click();
  await expect(page).not.toHaveURL(earlierRun);
  await expect(page.getByRole("heading", { name: "Simulation running" })).toBeVisible();
  await page.goBack();

  await expect(page).toHaveURL(earlierRun);
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main).toContainText(/Wallet A\s*Rp20\.000\s*Before Rp100\.000/);
  await expect(main).toContainText(/Wallet B\s*Rp80\.000\s*Before Rp0/);
});

const scenarios = [
  ["Normal transfer", "Transfer completed"],
  ["Insufficient balance", "Overdraft prevented"],
  ["Duplicate requests", "Duplicate payments prevented"],
  ["Failed transaction", "Failed transfer rolled back"],
  ["Unauthorized access", "Unauthorized access blocked"],
  ["Ledger reconciliation", "Balances match the books"],
] as const;

for (const [scenario, headline] of scenarios) {
  test(`${scenario}: ${headline}`, async ({ page }) => {
    await visit(page, "/playground");
    await choose(page, page, "Scenario", scenario);
    await run(page);

    await expect(page.getByRole("heading", { name: headline })).toBeVisible();
    await expect(page.getByText(allChecksPassed)).toBeVisible();
  });
}

test("a reused key with another amount is rejected", async ({ page }) => {
  await visit(page, "/playground?scenario=duplicate-requests");
  await page.getByRole("button", { name: "Configure" }).click();
  const configuration = panel(page, "Configure");
  await configuration.getByRole("radio", { name: /different amount/i }).click();
  await configuration.getByRole("button", { name: "Run simulation" }).click();

  await expect(page.getByRole("heading", { name: "Altered retries rejected" })).toBeVisible();
});

test("a failed transfer can be retried with the same key", async ({ page }) => {
  await visit(page, "/playground?scenario=failed-transaction");
  await page.getByRole("button", { name: "Configure" }).click();
  const configuration = panel(page, "Configure");
  await configuration.getByRole("switch", { name: /retry/i }).click();
  await configuration.getByRole("button", { name: "Run simulation" }).click();

  await expect(page.getByRole("heading", { name: "Rolled back, then recovered" })).toBeVisible();
});

test("reconciliation finds a tampered balance", async ({ page }) => {
  await visit(page, "/playground?scenario=ledger-reconciliation");
  await page.getByRole("button", { name: "Configure" }).click();
  const configuration = panel(page, "Configure");
  await configuration.getByRole("textbox", { name: /drift|tamper/i }).fill("5000");
  await configuration.getByRole("button", { name: "Run simulation" }).click();

  await expect(page.getByRole("heading", { name: "Tampered balance detected" })).toBeVisible();
  await expect(page.getByText(/reported a difference of Rp5\.000/)).toBeVisible();
});

test("invalid parameters are explained next to the field", async ({ page }) => {
  await visit(page, "/playground");
  await page.getByRole("button", { name: "Configure" }).click();
  const configuration = panel(page, "Configure");
  const amount = configuration.getByRole("textbox", { name: "Amount per request" });
  await amount.fill("2000000000");
  await configuration.getByRole("button", { name: "Run simulation" }).click();

  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(amount).toHaveAccessibleDescription(/Rp1\.000\.000\.000/);
  await configuration.getByRole("button", { name: "Reset defaults" }).click();
  await expect(amount).toHaveValue("80.000");
});
