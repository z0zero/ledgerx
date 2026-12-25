import { expect, test, type Locator } from "@playwright/test";
import { panel, valueOf, visit } from "./support";

test("a declined request explains itself and shows what was sent and received", async ({ page }) => {
  await visit(page, "/playground");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();

  await page
    .getByRole("table", { name: "Request details" })
    .getByRole("row", { name: /Declined/ })
    .getByRole("button")
    .click();
  const inspector = panel(page, /^Request [AB]$/);

  await expect(inspector.getByText("Insufficient funds")).toBeVisible();
  await expect(inspector.getByText("Only Rp20.000 was available for this Rp80.000 transfer.")).toBeVisible();
  await expect(valueOf(inspector, "Transferred")).toHaveText("Rp0");
  await expect(valueOf(inspector, "Ledger entries")).toHaveText("0");
  await expect(valueOf(inspector, "HTTP status")).toContainText("422");
  await expect(inspector.getByText("No funds moved for this request.")).toBeVisible();

  await inspector.getByRole("tab", { name: "Request" }).click();
  await expect(inspector.getByText("Idempotency-Key")).toBeVisible();
  await expect(inspector.getByText("Bearer ••••••")).toBeVisible();
  await inspector.getByRole("tab", { name: "Response" }).click();
  await expect(inspector.getByText("INSUFFICIENT_FUNDS")).toBeVisible();
});

test("the inspector works with the keyboard alone", async ({ page, isMobile }) => {
  test.skip(isMobile, "Phones have no keyboard navigation to test.");
  await visit(page, "/playground");
  await page.getByRole("button", { name: "Run simulation" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();

  const trigger = page.getByRole("table", { name: "Request details" }).getByRole("button").first();
  await trigger.focus();
  await page.keyboard.press("Enter");
  const inspector = panel(page, /^Request [AB]$/);
  await expect(inspector.getByRole("heading", { level: 2 }).first()).toBeFocused();

  await inspector.getByRole("tab", { name: "Summary" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(inspector.getByRole("tab", { name: "Request" })).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("Escape");
  await expect(inspector).toBeHidden();
  await expect(trigger).toBeFocused();
});

/** Where an element is in the window, and how far the page is scrolled, as soon as nothing moves any more. */
function placeOf(element: Locator) {
  return element.evaluate(async (node) => {
    await Promise.allSettled(document.getAnimations().map(({ finished }) => finished));
    return { top: Math.round(node.getBoundingClientRect().top), scrolled: Math.round(window.scrollY) };
  });
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test.describe(`with the motion preference ${reducedMotion}`, () => {
    test.use({ contextOptions: { reducedMotion } });

    test("what was pressed stays in place while the inspector opens and closes", async ({ page }) => {
      await visit(page, "/playground");
      await page.getByRole("button", { name: "Run simulation" }).click();
      // Not found by its role on phones, because the sheet hides the page from assistive technologies.
      const pressed = page.locator("table button").last();
      await pressed.evaluate((element) => element.scrollIntoView({ block: "center" }));
      const before = await placeOf(pressed);
      expect(before.scrolled).toBeGreaterThan(0);

      await pressed.click();
      const inspector = panel(page, /^Request [AB]$/);
      await expect(inspector).toBeVisible();
      await expect.poll(async () => Math.abs((await placeOf(pressed)).top - before.top)).toBeLessThan(2);

      await inspector.getByRole("button", { name: "Close" }).click();
      await expect(inspector).toBeHidden();
      await expect.poll(() => placeOf(pressed)).toEqual(before);
    });
  });
}
