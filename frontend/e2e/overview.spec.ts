import { expect, test } from "@playwright/test";
import { visit } from "./support";

test("the featured simulation runs in place and opens in the playground", async ({ page }) => {
  await visit(page);
  await expect(page.getByText("What happens when two transfers compete for the same balance?")).toBeVisible();

  await page.getByRole("button", { name: "Run simulation" }).click();

  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  await expect(page.getByText("Total funds unchanged")).toBeVisible();
  await expect(page.getByText("Ledger balanced")).toBeVisible();
  await expect(page.getByText("Before Rp100.000")).toBeVisible();
  const newest = page.getByRole("list", { name: "Recent activity" }).getByRole("listitem").first();
  await expect(newest).toContainText("Concurrent transfers");
  await expect(newest).toContainText("2 requests");

  await page.getByRole("link", { name: "Open in Playground" }).click();
  await expect(page).toHaveURL(/\/playground\?.*run=/);
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
});
