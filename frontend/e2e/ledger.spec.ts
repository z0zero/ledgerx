import { expect, test } from "@playwright/test";
import { choose, panel, valueOf, visit } from "./support";

test("simulated transfers can be filtered, inspected and reconciled", async ({ page }) => {
  await visit(page, "/playground");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  await page.getByRole("link", { name: "View ledger" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Ledger" })).toBeVisible();
  await expect(page).toHaveURL(/run=/);
  const journal = page.getByRole("table", { name: "Journal" });
  await expect(journal.getByText("Run 1 · Concurrent transfers").first()).toBeVisible();

  await choose(page, page, "Status", "Declined");
  await expect(page).toHaveURL(/status=declined/);
  await expect(journal.getByText("No entries")).toHaveCount(1);

  await choose(page, page, "Status", "Posted");
  await journal.getByRole("link", { name: /Transfer/ }).click();
  const inspector = panel(page, "Transfer");
  await inspector.getByRole("tab", { name: "Entries" }).click();
  await expect(inspector.getByText("Debit")).toBeVisible();
  await expect(inspector.getByText("Credit")).toBeVisible();
  await inspector.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Reconcile now" }).click();
  await expect(valueOf(page, "Status")).toContainText("Balanced");
  const debits = await valueOf(page, "Total debits").textContent();
  expect(debits).toMatch(/^Rp[\d.]+$/);
  await expect(valueOf(page, "Total credits")).toHaveText(debits ?? "missing");
});

test("a search without results offers a way back", async ({ page }) => {
  await visit(page, "/ledger");
  await page.getByRole("searchbox", { name: "Search" }).fill("nothing has this note");

  await expect(page.getByText("No transactions match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("table", { name: "Journal" }).getByRole("link")).toHaveCount(1);
});
