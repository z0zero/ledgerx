import { expect, test } from "@playwright/test";
import { openAccountMenu, valueOf, visit } from "./support";

test("the metrics follow the traffic", async ({ page, browser, baseURL }) => {
  await visit(page, "/system");
  await expect(valueOf(page, "API")).toContainText("Online");
  await expect(valueOf(page, "Database")).toContainText("Online");
  const posted = async () => Number((await valueOf(page, "Posted").textContent())?.replace(/\D/g, ""));
  const before = await posted();

  // Another visitor moves money. The page has to notice it without being touched.
  const other = await browser.newPage({ baseURL });
  await visit(other, "/playground");
  await other.getByRole("button", { name: "Run simulation" }).click();
  await expect(other.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  await other.close();

  await expect.poll(posted, { timeout: 12_000 }).toBeGreaterThan(before);
});

test("the API documentation opens in a new tab", async ({ page, isMobile }) => {
  await visit(page);
  if (isMobile) {
    await openAccountMenu(page);
  }
  const [documentation] = await Promise.all([
    page.context().waitForEvent("page"),
    page.getByRole("link", { name: "API docs" }).click(),
  ]);

  await expect(documentation.getByRole("heading", { name: /LedgerX/ })).toBeVisible();
  await expect(documentation.getByText("/api/v1/transfers", { exact: true })).toBeVisible();
});
