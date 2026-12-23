import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { navigateTo, panel, visit } from "./support";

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

/** Texts that are printed over each other. */
async function overlapsIn(element: Locator) {
  return element.evaluate((root) => {
    /** Every line of a text, without what the elements around it cut off. */
    function linesOf(node: Node) {
      const range = document.createRange();
      range.selectNodeContents(node);
      return Array.from(range.getClientRects(), ({ left, right, top, bottom }) => {
        for (let parent = node.parentElement; parent && parent !== root; parent = parent.parentElement) {
          if (getComputedStyle(parent).overflow !== "visible") {
            const box = parent.getBoundingClientRect();
            [left, right] = [Math.max(left, box.left), Math.min(right, box.right)];
            [top, bottom] = [Math.max(top, box.top), Math.min(bottom, box.bottom)];
          }
        }
        return { node, left, right, top, bottom };
      });
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const lines: ReturnType<typeof linesOf> = [];
    while (walker.nextNode()) {
      lines.push(...linesOf(walker.currentNode));
    }
    // Text for screen readers takes one pixel.
    const visible = lines.filter(({ left, right }) => right - left > 1);
    return visible.flatMap((one, index) =>
      visible
        .slice(index + 1)
        .filter(
          (other) =>
            other.node !== one.node &&
            Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 &&
            Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > (one.bottom - one.top) / 2,
        )
        .map((other) => `${one.node.textContent} | ${other.node.textContent}`),
    );
  });
}

/** Texts that end early, because there is no room for the rest. */
async function cutOffIn(rows: Locator) {
  return rows.evaluateAll((elements) =>
    elements
      .filter((element) => element.children.length === 0 && element.clientWidth > 1)
      .filter(
        ({ scrollWidth, clientWidth, scrollHeight, clientHeight }) =>
          scrollWidth > clientWidth + 1 || scrollHeight > clientHeight + 1,
      )
      .map(({ textContent }) => textContent),
  );
}

test("the largest amounts stay in their columns and leave room for the names", async ({ page, isMobile }) => {
  test.skip(isMobile, "The widths are set here, one browser is enough.");
  await visit(page, "/wallets");
  await page.getByRole("button", { name: "Add funds to Wallet A" }).click();
  const funding = panel(page, "Add funds");
  await funding.getByRole("textbox", { name: "Amount" }).fill("1000000000");
  await funding.getByRole("button", { name: "Add funds" }).click();
  await expect(funding.getByText("Funds added")).toBeVisible();
  await navigateTo(page, "Ledger");
  const journal = page.getByRole("table", { name: "Journal" });
  await expect(journal).toContainText("Rp1.000.100.000");

  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await test.step(`at ${width} px`, async () => {
      expect(await overlapsIn(journal)).toEqual([]);
      expect(await cutOffIn(journal.locator("tbody *"))).toEqual([]);
      await expectNoHorizontalScrolling(page);
    });
  }
  await journal.getByRole("link", { name: "Sandbox funding" }).first().click();
  await expect(page.getByRole("complementary", { name: "Sandbox funding" })).toBeVisible();
  for (const width of [1440, 1280, 1200]) {
    await page.setViewportSize({ width, height: 900 });
    await test.step(`next to the inspector at ${width} px`, async () => {
      expect(await overlapsIn(journal)).toEqual([]);
      expect(await cutOffIn(journal.locator("tbody *"))).toEqual([]);
      await expectNoHorizontalScrolling(page);
    });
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
