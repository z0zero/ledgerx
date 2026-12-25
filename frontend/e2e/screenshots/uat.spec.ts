import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  answerWithProblem,
  loseNextAnswer,
  reportFailedSimulation,
  reportTamperedBalance,
  withholdAnswer,
} from "../stubbed-answers";
import { choose, panel, visit } from "../support";

// The pictures show the final state of every animation.
test.use({ contextOptions: { reducedMotion: "reduce" } });

/** What a phone shows below the first screen has to be named as the subject to be in the picture. */
async function capture(page: Page, name: string, subject?: Locator) {
  await subject?.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.evaluate(() => document.fonts.ready);
  // Otherwise whatever lies below the last click looks as if the pointer were on it.
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: `../docs/uat/${test.info().project.name}/${name}.png`,
    animations: "disabled",
  });
}

async function runDefault(page: Page, scenario?: string) {
  await visit(page, "/playground");
  if (scenario) {
    await choose(page, page, "Scenario", scenario);
  }
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByRole("table", { name: "Request details" })).toBeVisible();
}

test("overview", async ({ page }) => {
  await visit(page);
  await expect(page.getByRole("list", { name: "Recent activity" }).getByRole("listitem")).toHaveCount(3);
  await capture(page, "overview");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  await capture(page, "overview-result");
});

test("playground result and request inspector", async ({ page }) => {
  await runDefault(page);
  await capture(page, "playground-result");
  await page
    .getByRole("table", { name: "Request details" })
    .getByRole("row", { name: /Declined/ })
    .getByRole("button")
    .click();
  const inspector = panel(page, /^Request [AB]$/);
  await expect(inspector).toBeVisible();
  await capture(page, "request-inspector");
  await inspector.getByRole("tab", { name: "Response" }).click();
  await capture(page, "request-inspector-response");
});

test("playground configuration with 50 requests", async ({ page, isMobile }) => {
  await visit(page, "/playground");
  await page.getByRole("button", { name: "Configure" }).click();
  const configuration = panel(page, "Configure");
  await configuration.getByRole("textbox", { name: "Amount per request" }).fill("10000");
  await configuration.getByRole("spinbutton", { name: "Concurrent requests" }).fill("50");
  await expect(page.getByText("40 declined")).toHaveCount(1);
  await capture(page, "playground-configuration");
  if (isMobile) {
    await configuration.getByRole("button", { name: "Close" }).click();
    await capture(page, "playground-expected-outcome", page.getByText("40 declined"));
    await page.getByRole("button", { name: "Run simulation" }).click();
  } else {
    await configuration.getByRole("button", { name: "Run simulation" }).click();
  }
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  await capture(page, "playground-50-requests");
  await capture(page, "playground-expected-vs-actual", page.getByText("11 of 11 checks passed"));
});

for (const [scenario, name] of [
  ["Failed transaction", "scenario-rollback"],
  ["Duplicate requests", "scenario-duplicates"],
  ["Unauthorized access", "scenario-unauthorized"],
  ["Ledger reconciliation", "scenario-reconciliation"],
] as const) {
  test(name, async ({ page }) => {
    await runDefault(page, scenario);
    await capture(page, name);
  });
}

test("wallets", async ({ page }) => {
  await visit(page, "/wallets");
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  const transfer = panel(page, "Transfer");
  await choose(transfer, page, "From", /Wallet A/);
  await choose(transfer, page, "To", /Wallet B/);
  await transfer.getByRole("textbox", { name: "Amount" }).fill("250000");
  await transfer.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(transfer.getByText("Transfer declined")).toBeVisible();
  await capture(page, "wallets-transfer-declined");
  await transfer.getByRole("button", { name: "Close" }).click();
  await page.getByRole("link", { name: /Wallet A/ }).click();
  await expect(page.getByRole("table", { name: /Wallet A/ })).toBeVisible();
  await capture(page, "wallets");
});

test("ledger", async ({ page, isMobile }) => {
  await runDefault(page);
  await page.getByRole("link", { name: "View ledger" }).click();
  const journal = page.getByRole("table", { name: "Journal" });
  await expect(journal).toBeVisible();
  await capture(page, "ledger");
  if (isMobile) {
    await capture(page, "ledger-journal", journal);
  }
  await journal
    .getByRole("link", { name: /Transfer/ })
    .last()
    .click();
  await expect(panel(page, "Transfer")).toBeVisible();
  await capture(page, "ledger-transaction");
});

test("system", async ({ page }) => {
  await runDefault(page);
  await visit(page, "/system");
  await expect(page.getByRole("heading", { name: "Traffic" })).toBeVisible();
  await capture(page, "system");
  await capture(page, "system-connections", page.getByRole("heading", { name: "Database connections" }));
});

test("account pages", async ({ page }) => {
  await visit(page, "/sign-in");
  await capture(page, "sign-in");
  await visit(page, "/register");
  await capture(page, "register");
});

test("loading, empty and error states", async ({ page }) => {
  const url = "**/api/v1/ledger/transactions?**";
  const release = await withholdAnswer(page, url);
  await visit(page, "/ledger");
  const placeholder = page.locator("[aria-busy=true]").first();
  await expect(placeholder).toBeVisible();
  await capture(page, "state-loading", placeholder);
  release();

  await page.getByRole("searchbox", { name: "Search" }).fill("nothing has this note");
  const emptyList = page.getByText("No transactions match these filters.");
  await expect(emptyList).toBeVisible();
  await capture(page, "state-empty", emptyList);

  await page.route(url, (route) =>
    answerWithProblem(route, 400, "MALFORMED_REQUEST", "The transactions could not be read."),
  );
  await visit(page, "/ledger");
  const explanation = page.getByText("The transactions could not be read.");
  await expect(explanation).toBeVisible();
  await capture(page, "state-error", explanation);
});

test("a transfer whose answer gets lost", async ({ page }) => {
  await loseNextAnswer(page, "**/api/v1/transfers");
  await visit(page, "/wallets");
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  const transfer = panel(page, "Transfer");
  await transfer.getByRole("textbox", { name: "Amount" }).fill("25000");
  await transfer.getByRole("textbox", { name: "Note" }).fill("Lunch");
  await transfer.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(transfer.getByRole("alert")).toBeVisible();
  await capture(page, "state-lost-answer");
  await transfer.getByRole("button", { name: "Try again" }).click();
  await expect(transfer.getByRole("heading", { name: "Already completed" })).toBeVisible();
  await capture(page, "state-lost-answer-recovered");
});

test("a ledger that is out of balance", async ({ page }) => {
  await reportTamperedBalance(page);
  await visit(page, "/ledger");
  await expect(page.getByRole("alert")).toContainText("Wallet A");
  await capture(page, "state-out-of-balance");
});

test("a simulation that does not match its prediction", async ({ page }) => {
  await reportFailedSimulation(page);
  await runDefault(page);
  await capture(page, "state-failed-simulation");
});

test("a backend that cannot be reached", async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.abort("connectionrefused"));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /unavailable/ })).toBeVisible();
  await capture(page, "state-unavailable");
});
