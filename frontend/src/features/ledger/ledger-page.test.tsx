import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { beforeEach, describe, expect, it } from "vitest";
import { Component } from "@/features/ledger/ledger-page";
import { declinedTransferOf, transferOf } from "@/features/ledger/transaction-fixtures";
import { queryKeys } from "@/lib/api/queries";
import { createQueryClient } from "@/lib/api/query-client";
import type { Transaction } from "@/lib/api/types";
import { stubMediaQueries } from "@/test/media-queries";
import { heldBack, json, problem, scriptFetch, type Reply } from "@/test/scripted-fetch";

const SEARCH = "GET /api/v1/ledger/transactions";
const RECONCILIATION = "GET /api/v1/ledger/reconciliation";
const GONE = "01a2a208-0000-7000-8000-0000000000ff";

const balanced = json({
  balanced: true,
  checkedAt: new Date(2026, 11, 23, 9, 2, 41).toISOString(),
  durationMs: 5,
  entriesChecked: 2,
  totalDebits: 80_000,
  totalCredits: 80_000,
  checks: [],
  discrepancies: [],
});

/** Answers like the API: a page behind the last one is empty, but knows how many transactions there are. */
function found(items: Transaction[], totalItems = items.length): Reply {
  return (request) => {
    const params = new URL(request.url).searchParams;
    const page = Number(params.get("page"));
    const size = Number(params.get("size"));
    const totalPages = Math.ceil(totalItems / size);
    return Response.json({ items: page < totalPages ? items : [], page, size, totalItems, totalPages });
  };
}

function renderLedger(search = "", queryClient = createQueryClient()) {
  const router = createMemoryRouter(
    [
      { path: "/ledger", Component },
      { path: "/", element: "Another page" },
    ],
    { initialEntries: ["/", `/ledger${search}`] },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const transaction = () => screen.findByRole("link", { name: "Transfer" });

beforeEach(() => {
  stubMediaQueries();
});

describe("a link that is out of date", () => {
  it("shows the last page when there are not that many any more", async () => {
    scriptFetch({ [RECONCILIATION]: balanced, [SEARCH]: found([transferOf()], 21) });
    const router = renderLedger("?page=7");

    expect(await transaction()).toBeVisible();
    expect(router.state.location.search).toBe("?page=2");
  });

  it("shows the journal when the transaction does not exist", async () => {
    scriptFetch({
      [RECONCILIATION]: balanced,
      [SEARCH]: found([transferOf()]),
      [`GET /api/v1/ledger/transactions/${GONE}`]: problem(404, "TRANSACTION_NOT_FOUND"),
    });
    const router = renderLedger(`?status=posted&tx=${GONE}`);

    await waitFor(() => expect(router.state.location.search).toBe("?status=posted"));
    expect(await transaction()).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows everything when the simulation run does not exist", async () => {
    scriptFetch({
      [RECONCILIATION]: balanced,
      [SEARCH]: (request) => found(request.url.includes(GONE) ? [] : [transferOf()])(request),
      [`GET /api/v1/sandbox/simulations/${GONE}`]: problem(404, "SIMULATION_NOT_FOUND"),
    });
    const router = renderLedger(`?run=${GONE}`);

    expect(await transaction()).toBeVisible();
    expect(router.state.location.search).toBe("");
  });
});

it("tells an existing run without transactions from a search without results", async () => {
  scriptFetch({
    [RECONCILIATION]: balanced,
    [SEARCH]: found([]),
    [`GET /api/v1/sandbox/simulations/${GONE}`]: json({ id: GONE, number: 3 }),
  });
  renderLedger(`?run=${GONE}`);

  expect(await screen.findByText("Run 3 recorded no transactions.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Remove filter Run 3" })).toBeVisible();
});

it("waits for the complete name of a run although its number is known", async () => {
  const run = "01a2a208-0000-7000-8000-000000000003";
  const transactions = found([transferOf({ origin: "Run 3 · Concurrent transfers" })]);
  const name = heldBack(transactions);
  const isAboutName = ({ url }: Request) => new URL(url).searchParams.get("size") === "1";
  scriptFetch({
    [RECONCILIATION]: balanced,
    [SEARCH]: (request) => (isAboutName(request) ? name.reply : transactions)(request),
  });
  const queryClient = createQueryClient();
  queryClient.setQueryData(queryKeys.run(run), { id: run, number: 3 });
  renderLedger(`?run=${run}`, queryClient);

  expect(await transaction()).toBeVisible();
  expect(screen.queryByRole("button", { name: /Remove filter/ })).not.toBeInTheDocument();
  name.release();
  expect(
    await screen.findByRole("button", { name: "Remove filter Run 3 · Concurrent transfers" }),
  ).toBeVisible();
});

it("keeps the last results when a check fails, and says how old they are", async () => {
  scriptFetch({
    [RECONCILIATION]: [balanced, problem(429, "RATE_LIMITED", { detail: "Too many requests." })],
    [SEARCH]: found([transferOf()]),
  });
  renderLedger();
  expect(await screen.findByText("2 entries checked at 09:02:41 in 5 ms")).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "Reconcile now" }));

  expect(await screen.findByText("The last check failed. These results are from 09:02:41.")).toBeVisible();
  expect(screen.getByText("Balanced")).toBeVisible();
});

it("keeps the journal when it cannot be loaded again", async () => {
  scriptFetch({
    [RECONCILIATION]: balanced,
    [SEARCH]: [found([transferOf()]), problem(429, "RATE_LIMITED", { detail: "Too many requests." })],
  });
  const queryClient = createQueryClient();
  renderLedger("", queryClient);
  expect(await transaction()).toBeVisible();

  await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.transactionSearch }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "This page may be out of date. Too many requests.",
  );
  expect(await transaction()).toBeVisible();
});

it("does not fill the history with closed details", async () => {
  scriptFetch({ [RECONCILIATION]: balanced, [SEARCH]: found([transferOf()]) });
  const router = renderLedger();
  for (let time = 0; time < 3; time += 1) {
    await userEvent.click(await transaction());
    await userEvent.click(await screen.findByRole("button", { name: "Close" }));
  }

  await act(() => router.navigate(-1));
  expect(router.state.location.pathname).toBe("/ledger");
  await act(() => router.navigate(-1));
  expect(router.state.location.pathname).toBe("/");
});

it("forgets what was typed last when the filters are cleared", async () => {
  const server = scriptFetch({ [RECONCILIATION]: balanced, [SEARCH]: found([]) });
  const router = renderLedger("?query=rent");
  const clear = await screen.findByRole("button", { name: "Clear filters" });
  server.on(SEARCH, found([transferOf()]));

  await userEvent.type(screen.getByRole("searchbox", { name: "Search" }), "s");
  await userEvent.click(clear);

  expect(await transaction()).toBeVisible();
  // Longer than the search waits for the next key.
  await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
  expect(router.state.location.search).toBe("");
  expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("");
});

describe("the entries of a transaction", () => {
  async function openEntries(transaction: Transaction) {
    scriptFetch({ [RECONCILIATION]: balanced, [SEARCH]: found([transaction]) });
    renderLedger(`?tx=${transaction.id}`);
    const inspector = within(await screen.findByRole("dialog", { name: "Transfer" }));
    await userEvent.click(inspector.getByRole("tab", { name: "Entries" }));
    return inspector;
  }

  it("add up to the same amount on both sides", async () => {
    const inspector = await openEntries(transferOf());
    expect(inspector.getByText("Both sides are equal: Rp80.000")).toBeVisible();
  });

  it("raise an alarm when they do not", async () => {
    const [debit, credit] = transferOf().entries;
    const entries = debit && credit ? [debit, { ...credit, amount: 70_000 }] : [];
    const inspector = await openEntries(transferOf({ entries }));
    expect(inspector.getByText("The two sides differ: Rp80.000 and Rp70.000")).toBeVisible();
  });

  it("do not exist for a declined transfer", async () => {
    const inspector = await openEntries(declinedTransferOf());
    expect(inspector.getByText("No entries were written, because no money moved.")).toBeVisible();
  });
});
