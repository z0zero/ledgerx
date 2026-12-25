import { expect, test, type Page } from "@playwright/test";
import { loseNextAnswer } from "./stubbed-answers";
import { choose, navigateTo, panel, valueOf, visit } from "./support";

/** From Wallet A to Wallet B, with a panel that is not open yet. */
async function sendTransfer(page: Page, amount: string) {
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  const transfer = panel(page, "Transfer");
  await transfer.getByRole("textbox", { name: "Amount" }).fill(amount);
  await transfer.getByRole("button", { name: "Transfer", exact: true }).click();
  return transfer;
}

test("open a wallet, add funds, transfer, and see an overdraft declined", async ({ page }) => {
  await visit(page, "/wallets");

  await page.getByRole("button", { name: "New wallet" }).click();
  const creation = panel(page, "New wallet");
  await creation.getByRole("textbox", { name: "Name" }).fill("Holiday savings");
  await creation.getByRole("button", { name: "Create wallet" }).click();
  await expect(page.getByRole("link", { name: /Holiday savings/ })).toBeVisible();

  await page.getByRole("button", { name: "Add funds to Holiday savings" }).click();
  const funding = panel(page, "Add funds");
  await funding.getByRole("textbox", { name: "Amount" }).fill("50000");
  await funding.getByRole("button", { name: "Add funds" }).click();
  await expect(funding.getByText("Funds added")).toBeVisible();
  await funding.getByRole("button", { name: "Close" }).click();
  await expect(valueOf(page, "Total wallet funds")).toContainText("Rp150.000");

  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  const transfer = panel(page, "Transfer");
  await choose(transfer, page, "From", /Holiday savings/);
  await choose(transfer, page, "To", /Wallet B/);
  await transfer.getByRole("textbox", { name: "Amount" }).fill("20000");
  await transfer.getByRole("textbox", { name: "Note" }).fill("Train ticket");
  await transfer.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(transfer.getByText("Transfer completed")).toBeVisible();

  await transfer.getByRole("button", { name: "New transfer" }).click();
  await choose(transfer, page, "From", /Holiday savings/);
  await choose(transfer, page, "To", /Wallet B/);
  await transfer.getByRole("textbox", { name: "Amount" }).fill("40000");
  await transfer.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(transfer.getByText("Transfer declined")).toBeVisible();
  await expect(transfer.getByText(/Rp30\.000/)).toBeVisible();
  await transfer.getByRole("button", { name: "Close" }).click();

  await page.getByRole("link", { name: /Holiday savings/ }).click();
  const history = page.getByRole("table", { name: /Holiday savings/ });
  await expect(history.getByRole("row", { name: /Declined/ })).toContainText("Rp40.000");
  await expect(history.getByRole("row", { name: /Train ticket/ })).toContainText("\u2212Rp20.000");
  await expect(history.getByRole("row", { name: /\+Rp50\.000/ })).toBeVisible();
  await expect(valueOf(page, "Total wallet funds")).toContainText("Rp150.000");
});

test("a double click sends one transfer and leaves its result on the screen", async ({ page }) => {
  await visit(page, "/wallets");
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  const transfer = panel(page, "Transfer");
  await transfer.getByRole("textbox", { name: "Amount" }).fill("20000");
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/v1/transfers")) {
      sent.push(request.url());
    }
  });
  await transfer.getByRole("button", { name: "Transfer", exact: true }).dblclick();
  await expect(transfer.getByText("Transfer completed")).toBeVisible();
  // On a fast computer the answer is there before the second click.
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });

  await expect(transfer.getByText("Transfer completed")).toBeVisible();
  expect(sent).toHaveLength(1);
  await transfer.getByRole("button", { name: "New transfer" }).click();
  await expect(transfer.getByRole("textbox", { name: "Amount" })).toHaveValue("");
});

test("a transfer whose answer got lost can be sent again, and the money moves once", async ({ page }) => {
  await loseNextAnswer(page, "**/api/v1/transfers");
  await visit(page, "/wallets");
  const transfer = await sendTransfer(page, "25000");

  await expect(transfer.getByRole("alert")).toContainText(
    "Trying again here is safe: the money cannot move twice.",
  );
  // The promise holds for this transfer, not for another one.
  await expect(transfer.getByRole("textbox", { name: "Amount" })).not.toBeEditable();
  await transfer.getByRole("button", { name: "Try again" }).click();

  await expect(transfer.getByRole("heading", { name: "Already completed" })).toBeVisible();
  await expect(transfer.getByText("so no money moved this time")).toBeVisible();
  await transfer.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("link", { name: /Wallet A/ })).toContainText("Rp75.000");
  await expect(page.getByRole("link", { name: /Wallet B/ })).toContainText("Rp25.000");
  const history = page.getByRole("table", { name: /Wallet A/ });
  await expect(history.getByRole("row", { name: /To Wallet B/ })).toHaveCount(1);
});

test("a transfer whose answer got lost does not move the money again later either", async ({ page }) => {
  await loseNextAnswer(page, "**/api/v1/transfers");
  await visit(page, "/wallets");
  const transfer = await sendTransfer(page, "30000");
  const amount = transfer.getByRole("textbox", { name: "Amount" });
  await expect(transfer.getByRole("alert")).toContainText("may or may not have gone through");
  await page.keyboard.press("Escape");
  await navigateTo(page, "Ledger");
  await navigateTo(page, "Wallets");

  // It is still waiting there, but nobody has to deal with it.
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(transfer.getByRole("alert")).toContainText("may or may not have gone through");
  await expect(amount).toHaveValue("30.000");
  await expect(amount).not.toBeEditable();
  await transfer.getByRole("button", { name: "New transfer" }).click();
  await expect(amount).toBeFocused();
  await amount.fill("10000");
  await transfer.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(transfer.getByText("Transfer completed")).toBeVisible();
  await transfer.getByRole("button", { name: "Close" }).click();

  await sendTransfer(page, "30000");

  await expect(transfer.getByText("so no money moved this time")).toBeVisible();
  await transfer.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("link", { name: /Wallet A/ })).toContainText("Rp60.000");
  await expect(page.getByRole("link", { name: /Wallet B/ })).toContainText("Rp40.000");
});

test("after a reload only the ledger knows a transfer whose answer got lost", async ({ page }) => {
  await loseNextAnswer(page, "**/api/v1/transfers");
  await visit(page, "/wallets");
  const transfer = await sendTransfer(page, "25000");
  await expect(transfer.getByRole("alert")).toContainText(
    "After a reload or in another tab, check the ledger before you send it again.",
  );

  await page.reload();
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(transfer.getByRole("textbox", { name: "Amount" })).toHaveValue("");
  await expect(transfer.getByRole("alert")).toBeHidden();
  await page.keyboard.press("Escape");

  // This is where the message sends people, and here is the answer.
  await navigateTo(page, "Ledger");
  const journal = page.getByRole("table", { name: "Journal" });
  await expect(journal.getByRole("link", { name: "Transfer" })).toHaveCount(1);
  await expect(journal).toContainText("Rp25.000");
  await expect(journal).not.toContainText("not moved");

  // The key is gone, so the same transfer is a new one. That is a limit of the design, see docs/architecture.md.
  await navigateTo(page, "Wallets");
  await sendTransfer(page, "25000");
  await expect(transfer.getByText("Transfer completed")).toBeVisible();
  await transfer.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("link", { name: /Wallet A/ })).toContainText("Rp50.000");
});

test("another tab does not know a top-up whose answer got lost, but the ledger does", async ({ page }) => {
  await loseNextAnswer(page, "**/api/v1/wallets/*/top-ups");
  await visit(page, "/wallets");
  await page.getByRole("button", { name: "Add funds to Wallet A" }).click();
  const funding = panel(page, "Add funds");
  await funding.getByRole("textbox", { name: "Amount" }).fill("50000");
  await funding.getByRole("button", { name: "Add funds" }).click();
  await expect(funding.getByRole("alert")).toContainText(
    "Trying again here is safe: they cannot be added twice. After a reload or in another tab, check the ledger before you add them again.",
  );

  const otherTab = await page.context().newPage();
  await visit(otherTab, "/wallets");
  await otherTab.getByRole("button", { name: "Add funds to Wallet A" }).click();
  await expect(panel(otherTab, "Add funds").getByRole("textbox", { name: "Amount" })).toHaveValue("");
  await otherTab.keyboard.press("Escape");
  await navigateTo(otherTab, "Ledger");
  await expect(otherTab.getByRole("table", { name: "Journal" })).toContainText("Rp50.000");

  // The first tab still has the key.
  await funding.getByRole("button", { name: "Try again" }).click();
  await expect(funding.getByRole("heading", { name: "Already added" })).toBeVisible();
  await funding.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("link", { name: /Wallet A/ })).toContainText("Rp150.000");
});

test("a transfer whose refusal got lost goes through once the wallet has enough money", async ({ page }) => {
  await loseNextAnswer(page, "**/api/v1/transfers");
  await visit(page, "/wallets");
  const transfer = await sendTransfer(page, "150000");
  await expect(transfer.getByRole("alert")).toContainText("may or may not have gone through");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Add funds to Wallet A" }).click();
  const funding = panel(page, "Add funds");
  await funding.getByRole("textbox", { name: "Amount" }).fill("100000");
  await funding.getByRole("button", { name: "Add funds" }).click();
  await expect(funding.getByText("Funds added")).toBeVisible();
  await funding.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await transfer.getByRole("button", { name: "Try again" }).click();

  await expect(transfer.getByText("Transfer completed")).toBeVisible();
  await transfer.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("link", { name: /Wallet A/ })).toContainText("Rp50.000");
  // The ledger remembers both attempts.
  const history = page.getByRole("table", { name: /Wallet A/ });
  await expect(history.getByRole("row", { name: /To Wallet B.*Declined/ })).toHaveCount(1);
  await expect(history.getByRole("row", { name: /To Wallet B.*Posted/ })).toHaveCount(1);
});

test("the keys scroll the answer to a transfer and not the page next to it", async ({ page, isMobile }) => {
  test.skip(isMobile, "Phones have no keyboard navigation to test.");
  await page.setViewportSize({ width: 1366, height: 560 });
  await visit(page, "/wallets");
  const transfer = await sendTransfer(page, "25000");
  await expect(transfer.getByRole("heading", { name: "Transfer completed" })).toBeFocused();
  const scrolled = () =>
    transfer.evaluate((panel) =>
      Array.from(document.querySelectorAll("*"))
        .filter(({ scrollTop }) => scrollTop > 0)
        .map((box) => (panel.contains(box) ? "panel" : "page")),
    );
  /** Browsers ignore a key that comes while the smooth scrolling of the last one ends. */
  async function scrollWith(key: string) {
    const atRest = page.evaluate(async () => {
      await new Promise((resolve) => {
        document.addEventListener("scrollend", resolve, { capture: true, once: true });
      });
    });
    await page.keyboard.press(key);
    await atRest;
  }

  // From the buttons below, there is a way back.
  await page.keyboard.press("Tab");
  await expect(transfer.getByRole("link", { name: "View in ledger" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await scrollWith("End");
  expect(await scrolled()).toEqual(["panel"]);
  await scrollWith("Home");
  expect(await scrolled()).toEqual([]);

  await transfer.getByText("Rp25.000").first().click();
  await scrollWith("End");
  expect(await scrolled()).toEqual(["panel"]);
});

test("a wallet name can be used only once", async ({ page }) => {
  await visit(page, "/wallets");
  await page.getByRole("button", { name: "New wallet" }).click();
  const creation = panel(page, "New wallet");
  await creation.getByRole("textbox", { name: "Name" }).fill("wallet a");
  await creation.getByRole("button", { name: "Create wallet" }).click();

  await expect(creation.getByRole("textbox", { name: "Name" })).toHaveAttribute("aria-invalid", "true");
});
