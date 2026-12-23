import type { Page, Route } from "@playwright/test";

/*
 * A healthy application cannot produce some situations, so single responses are replaced for them. Everything else uses the
 * answers of the real backend.
 */

export async function answerWithProblem(route: Route, status: number, code: string, detail: string) {
  await route.fulfill({
    status,
    contentType: "application/problem+json",
    body: JSON.stringify({
      type: `urn:ledgerx:problem:${code.toLowerCase().replaceAll("_", "-")}`,
      title: "Stubbed problem",
      status,
      detail,
      instance: new URL(route.request().url()).pathname,
      code,
      requestId: "req_stubbed00001",
    }),
  });
}

/** Lets the real backend answer and changes the result on its way back. */
async function changeAnswer(page: Page, url: string, change: (body: Record<string, unknown>) => void) {
  await page.route(url, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    change(body);
    await route.fulfill({ response, json: body });
  });
}

/** Nothing arrives before the returned function is called. */
export async function withholdAnswer(page: Page, url: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

/** The real backend does its work, but the connection breaks before anybody hears about it. */
export async function loseNextAnswer(page: Page, url: string) {
  await page.route(
    url,
    async (route) => {
      await route.fetch();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
}

/** As if somebody had changed the balance of Wallet A in the database. */
export async function reportTamperedBalance(page: Page) {
  await changeAnswer(page, "**/api/v1/ledger/reconciliation", (report) => {
    report.balanced = false;
    report.discrepancies = [
      {
        account: { id: "00000000-0000-7000-8000-000000000001", name: "Wallet A", kind: "WALLET" },
        storedBalance: 105_000,
        derivedBalance: 100_000,
        difference: 5_000,
      },
    ];
  });
}

/** As if the balance of Wallet A had been wrong after the simulation. */
export async function reportFailedSimulation(page: Page) {
  await changeAnswer(page, "**/api/v1/sandbox/simulations", (run) => {
    run.status = "FAILED";
    for (const check of run.checks as { code: string; passed: boolean; actual: unknown }[]) {
      if (check.code === "SOURCE_BALANCE") {
        check.passed = false;
        check.actual = 0;
      }
    }
  });
}
