import { expect, test } from "@playwright/test";
import { valueOf, visit } from "./support";

test("a first visit starts a demo session with funded wallets", async ({ page }) => {
  await visit(page);

  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await expect(
    page.getByText(
      "Simulate transfers with virtual funds and explore how LedgerX protects transaction integrity.",
    ),
  ).toBeVisible();
  await expect(valueOf(page, "Total wallet funds")).toContainText("Rp100.000");
  await expect(valueOf(page, "Total wallet funds")).toContainText("2 wallets");
  await expect(valueOf(page, "Ledger")).toContainText("Balanced");
  await expect(valueOf(page, "API status")).toContainText("Online");

  const activity = page.getByRole("list", { name: "Recent activity" }).getByRole("listitem");
  await expect(activity).toHaveCount(3);
  await expect(activity.nth(0)).toContainText("Sandbox funding");
  await expect(activity.nth(0)).toContainText("+Rp100.000");
  await expect(activity.nth(1)).toContainText("Wallet B");
  await expect(activity.nth(2)).toContainText("Wallet A");
});

test("a reload keeps the session and its wallets", async ({ page }) => {
  let demoSessions = 0;
  page.on("response", (response) => {
    // Not every request counts. LedgerX asks again when there are too many visitors at the moment.
    if (response.url().endsWith("/api/v1/auth/demo") && response.ok()) {
      demoSessions += 1;
    }
  });
  const newestWallet = page
    .getByRole("list", { name: "Recent activity" })
    .getByRole("link", { name: /Wallet created/ })
    .first();

  await visit(page);
  const walletBefore = await newestWallet.getAttribute("href");
  await page.reload();

  await expect(newestWallet).toHaveAttribute("href", walletBefore ?? "missing");
  expect(demoSessions).toBe(1);
});

test("the wallets of one visitor do not exist for another", async ({ page, browser }) => {
  await visit(page, "/wallets");
  await page.getByRole("link", { name: /Wallet A/ }).click();
  await expect(page).toHaveURL(/wallet=/);
  const wallet = new URL(page.url());

  const stranger = await browser.newContext({ baseURL: wallet.origin });
  const otherPage = await stranger.newPage();
  await visit(otherPage, wallet.pathname + wallet.search);

  // The address is not valid here. The page says so and falls back to the wallets of the second visitor.
  await expect(otherPage.getByText("This wallet is not available")).toBeVisible();
  await expect(otherPage.getByRole("link", { name: /Wallet A/ })).toBeVisible();
  await expect(otherPage).not.toHaveURL(wallet.href);
  await stranger.close();
});
