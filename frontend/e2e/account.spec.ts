import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { accountEntry, openAccountMenu, valueOf, visit, WAITING_FOR_A_SESSION } from "./support";

test("register, sign out and sign in again", async ({ page }) => {
  const email = `${randomUUID()}@example.com`;
  await visit(page);
  await openAccountMenu(page);
  await accountEntry(page, "Create account").click();
  await expect(page.getByRole("heading", { level: 1, name: "Create account" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
  await page.getByRole("textbox", { name: "Name" }).fill("Ayu Lestari");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();

  // A registered user starts with an empty workspace.
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
  await expect(valueOf(page, "Total wallet funds")).toContainText("Rp0");
  await openAccountMenu(page);
  await expect(page.getByText(email)).toBeVisible();
  await accountEntry(page, "Sign out").click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();

  // Signing out is respected: a reload does not start a demo session.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();

  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("wrong password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText(/email|password/i);

  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
});

test("the sandbox can be reset to its initial state", async ({ page }) => {
  await visit(page, "/wallets");
  await page.getByRole("link", { name: /Wallet A/ }).click();
  await expect(page).toHaveURL(/wallet=/);
  const oldWallet = page.url();

  await openAccountMenu(page);
  await accountEntry(page, "Reset sandbox").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reset sandbox" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await expect(valueOf(page, "Total wallet funds")).toContainText("Rp100.000");
  await page.goto(oldWallet);
  await expect(page.getByRole("link", { name: /Wallet A/ })).toBeVisible();
  await expect(page).not.toHaveURL(oldWallet);
});

test("a demo user is asked before signing out and can start over with another demo session", async ({
  page,
}) => {
  await visit(page);
  await openAccountMenu(page);
  await accountEntry(page, "Sign out").click();
  const question = page.getByRole("alertdialog", { name: "Leave this demo session?" });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();

  await openAccountMenu(page);
  await accountEntry(page, "Sign out").click();
  await question.getByRole("button", { name: "Sign out" }).click();

  const startOver = page.getByRole("button", { name: "Continue with a demo session" });
  await expect(startOver).toBeVisible();
  // Not always at the first attempt, because LedgerX may have too many visitors at the moment.
  await expect(async () => {
    if (await startOver.isVisible()) {
      await startOver.click({ timeout: 1_000 });
    }
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: WAITING_FOR_A_SESSION });
});
