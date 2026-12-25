import { expect, test } from "@playwright/test";
import {
  answerWithProblem,
  reportFailedSimulation,
  reportTamperedBalance,
  withholdAnswer,
} from "./stubbed-answers";
import { valueOf, visit } from "./support";

test("loading: the page keeps its shape while data is on its way", async ({ page }) => {
  const release = await withholdAnswer(page, "**/api/v1/wallets");

  await visit(page, "/wallets");
  await expect(page.locator("[aria-busy=true]").first()).toBeVisible();
  release();

  await expect(page.getByRole("link", { name: /Wallet A/ })).toBeVisible();
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
});

test("failure: an unexpected error is explained and can be retried", async ({ page }) => {
  const url = "**/api/v1/ledger/transactions?**";
  await page.route(url, (route) =>
    answerWithProblem(route, 400, "MALFORMED_REQUEST", "Something went wrong here."),
  );

  await visit(page, "/ledger");
  await expect(page.getByText("Something went wrong here.")).toBeVisible();
  await expect(page.getByText("req_stubbed00001")).toBeVisible();

  await page.unroute(url);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("table", { name: "Journal" })).toBeVisible();
});

test("an account that does not match its entries raises an alarm", async ({ page }) => {
  await reportTamperedBalance(page);

  await visit(page);
  await expect(valueOf(page, "Ledger")).toContainText("Out of balance");
  await visit(page, "/ledger");
  const alarm = page.getByRole("alert");
  await expect(alarm).toContainText("Wallet A");
  await expect(alarm).toContainText("Rp5.000");
});

test("a simulation that does not match its prediction is not shown as a success", async ({ page }) => {
  await reportFailedSimulation(page);

  await visit(page, "/playground");
  await page.getByRole("button", { name: "Run simulation" }).click();

  await expect(page.getByRole("heading", { name: "Results did not match the prediction" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeHidden();
  await expect(page.getByText(/^\d+ of \d+ checks passed$/)).not.toHaveText(/^(\d+) of \1 checks passed$/);
});

test("a busy sandbox asks for a moment of patience", async ({ page }) => {
  const url = "**/api/v1/sandbox/simulations";
  await page.route(url, (route) =>
    answerWithProblem(route, 429, "SANDBOX_BUSY", "Other simulations are running. Try again in a moment."),
  );

  await visit(page, "/playground");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByText("Other simulations are running. Try again in a moment.")).toBeVisible();

  await page.unroute(url);
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
});

test("recovery: the application starts by itself once the backend is back", async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.abort("connectionrefused"));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    /cannot be reached|unavailable/i,
  );

  await page.unroute("**/api/v1/**");
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible({ timeout: 20_000 });
});

test("an expired access token is renewed without interrupting the user", async ({ page }) => {
  await visit(page, "/wallets");
  let rejected = 0;
  await page.route("**/api/v1/ledger/**", async (route) => {
    if (rejected === 0) {
      rejected += 1;
      await answerWithProblem(
        route,
        401,
        "UNAUTHENTICATED",
        "The access token is missing, expired or invalid.",
      );
    } else {
      await route.continue();
    }
  });

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Ledger" }).click();
  await expect(page.getByRole("table", { name: "Journal" })).toBeVisible();
  expect(rejected).toBe(1);
});

test("an unknown address leads back to the application", async ({ page }) => {
  await visit(page, "/this-page-does-not-exist");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await page
    .getByRole("main")
    .getByRole("link", { name: /overview/i })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
});
