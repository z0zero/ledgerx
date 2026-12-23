import { expect, type Locator, type Page } from "@playwright/test";

/** All tests together start more demo sessions than one address gets at once, so some of them have to wait for their turn. */
export const WAITING_FOR_A_SESSION = 40_000;

/** Opens the application as somebody who has never been here before and waits until the page itself is there. */
export async function visit(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^(?!Starting LedgerX|Too many visitors)/,
    { timeout: WAITING_FOR_A_SESSION },
  );
}

/** The sidebar on wide screens, the tab bar on phones. */
export async function navigateTo(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(new RegExp(name));
}

/** A side panel is part of the page on wide screens and a modal sheet on small ones. */
export function panel(page: Page, name: string | RegExp): Locator {
  return page.getByRole("complementary", { name }).or(page.getByRole("dialog", { name }));
}

/** The value next to a label in a list of key figures or details. */
export function valueOf(scope: Page | Locator, label: string): Locator {
  return scope.locator(`dt:text-is("${label}") + dd`);
}

export async function choose(scope: Page | Locator, page: Page, label: string, option: string | RegExp) {
  await scope.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
}

/** Opens a menu on wide screens and a sheet on phones. Both offer the same entries. */
export async function openAccountMenu(page: Page) {
  await page.getByRole("button", { name: /^Account/ }).click();
}

export function accountEntry(page: Page, name: string): Locator {
  return page
    .getByRole("menuitem", { name })
    .or(page.getByRole("dialog").getByRole("button", { name, exact: true }));
}

/** Every check that was predicted has passed, however many there are. */
export const allChecksPassed = /^(\d+) of \1 checks passed$/;
