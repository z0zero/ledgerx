import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { panel, visit } from "./support";

const pages = ["/", "/wallets", "/playground", "/ledger", "/system", "/sign-in", "/register"];

/** Animations would be checked at a random moment, with colors that exist only for milliseconds. */
test.use({ contextOptions: { reducedMotion: "reduce" } });

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(
    violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.html).join(" | ")}`),
  ).toEqual([]);
}

async function expectNoHorizontalScrolling(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("no page scrolls sideways at any common width", async ({ page, isMobile }) => {
  test.skip(isMobile, "The widths are set here, one browser is enough.");
  test.slow();
  await visit(page);
  for (const path of pages) {
    await visit(page, path);
    await page.waitForLoadState("networkidle");
    for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await test.step(`${path} at ${width} px`, () => expectNoHorizontalScrolling(page));
    }
  }
});

for (const path of pages) {
  test(`accessibility of ${path}`, async ({ page }) => {
    await visit(page, path);
    await page.waitForLoadState("networkidle");
    await expectNoViolations(page);
  });
}

test("accessibility of a result, its inspector and the configuration", async ({ page }) => {
  await visit(page, "/playground");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByRole("heading", { name: "Double spending prevented" })).toBeVisible();
  await expectNoViolations(page);
  await expectNoHorizontalScrolling(page);

  await page.getByRole("table", { name: "Request details" }).getByRole("button").first().click();
  const inspector = panel(page, /^Request [AB]$/);
  await expect(inspector).toBeVisible();
  await expectNoViolations(page);
  await inspector.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Configure" }).click();
  await expect(panel(page, "Configure")).toBeVisible();
  await expectNoViolations(page);
  await expectNoHorizontalScrolling(page);
});
