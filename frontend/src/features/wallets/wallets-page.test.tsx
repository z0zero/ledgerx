import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider, type RouterNavigateOptions } from "react-router";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DockContext } from "@/components/shell/dock-context";
import { Toaster } from "@/components/ui/sonner";
import { Component } from "@/features/wallets/wallets-page";
import { openTopUps, openTransfers } from "@/lib/api/mutations";
import { createQueryClient } from "@/lib/api/query-client";
import type {
  Transaction,
  Wallet,
  WalletList,
  WalletTransaction,
  WalletTransactionPage,
} from "@/lib/api/types";
import { formatTime } from "@/lib/format";
import { stubMediaQueries } from "@/test/media-queries";
import { heldBack, json, noConnection, problem, scriptFetch, type Reply } from "@/test/scripted-fetch";

// Every test loads a whole page. On a busy machine that can take longer than the default of one second.
configure({ asyncUtilTimeout: 4_000 });

const WALLETS = "GET /api/v1/wallets";
const CREATE = "POST /api/v1/wallets";
const HISTORY_A = "GET /api/v1/wallets/a/transactions";
const HISTORY_B = "GET /api/v1/wallets/b/transactions";
const HISTORY_C = "GET /api/v1/wallets/c/transactions";
const TOP_UP_A = "POST /api/v1/wallets/a/top-ups";
const TRANSFER = "POST /api/v1/transfers";

const walletA: Wallet = {
  id: "a",
  name: "Wallet A",
  balance: 100_000,
  currency: "IDR",
  createdAt: "2026-01-01T08:00:00Z",
};
const walletB: Wallet = { ...walletA, id: "b", name: "Wallet B", balance: 0 };
const walletC: Wallet = { ...walletB, id: "c", name: "Wallet C" };

const topUp: WalletTransaction = {
  transactionId: "t1",
  type: "TOP_UP",
  status: "POSTED",
  declineReason: null,
  direction: "IN",
  amount: 100_000,
  counterparty: "Virtual funding",
  balanceAfter: 100_000,
  note: null,
  createdAt: "2026-01-01T09:30:00Z",
};
const declined: WalletTransaction = {
  ...topUp,
  transactionId: "t2",
  type: "TRANSFER",
  status: "DECLINED",
  declineReason: "INSUFFICIENT_FUNDS",
  direction: "OUT",
  amount: 250_000,
  counterparty: "Wallet B",
  balanceAfter: null,
};

const accountA = { id: "a", name: "Wallet A", kind: "WALLET" } as const;
const accountB = { id: "b", name: "Wallet B", kind: "WALLET" } as const;
const funding = { id: "f", name: "Virtual funding", kind: "FUNDING_SOURCE" } as const;
const posted: Transaction = {
  id: "t3",
  type: "TRANSFER",
  status: "POSTED",
  declineReason: null,
  amount: 25_000,
  currency: "IDR",
  debitAccount: accountA,
  creditAccount: accountB,
  availableBalance: null,
  note: null,
  requestId: "req_1",
  origin: null,
  correlationId: null,
  createdAt: "2026-01-01T10:00:00Z",
  entries: [
    {
      id: 1,
      account: accountA,
      direction: "DEBIT",
      amount: 25_000,
      balanceBefore: 100_000,
      balanceAfter: 75_000,
    },
    { id: 2, account: accountB, direction: "CREDIT", amount: 25_000, balanceBefore: 0, balanceAfter: 25_000 },
  ],
};

const funded: Transaction = {
  ...posted,
  id: "t4",
  type: "TOP_UP",
  amount: 50_000,
  debitAccount: funding,
  creditAccount: accountA,
  entries: [
    {
      id: 3,
      account: funding,
      direction: "DEBIT",
      amount: 50_000,
      balanceBefore: 100_000,
      balanceAfter: 150_000,
    },
    {
      id: 4,
      account: accountA,
      direction: "CREDIT",
      amount: 50_000,
      balanceBefore: 100_000,
      balanceAfter: 150_000,
    },
  ],
};

const REPLAYED = { status: 201, headers: { "Idempotency-Replayed": "true" } };

const overdraft = problem(422, "INSUFFICIENT_FUNDS", {
  detail: "Only Rp100.000 was available for this Rp100.001 transfer.",
  transactionId: "t2",
  requested: 100_001,
  available: 100_000,
});

const listOf = (...wallets: Wallet[]) =>
  json({
    wallets,
    totalBalance: wallets.reduce((total, { balance }) => total + balance, 0),
  } satisfies WalletList);

/** Answers with the requested page, like the server does. A page behind the last one is empty. */
const historyOf =
  (...transactions: WalletTransaction[]): Reply =>
  (request) => {
    const params = new URL(request.url).searchParams;
    const [page, size] = [Number(params.get("page")), Number(params.get("size"))];
    return Response.json({
      items: transactions.slice(page * size, (page + 1) * size),
      page,
      size,
      totalItems: transactions.length,
      totalPages: Math.ceil(transactions.length / size),
    } satisfies WalletTransactionPage);
  };

/** Opens the page for a demo user, unless the script says otherwise, and waits until everything is loaded. */
async function visit(address: string, script: Record<string, Reply | Reply[]> = {}) {
  const server = scriptFetch({
    [WALLETS]: listOf(walletA, walletB),
    [HISTORY_A]: historyOf(topUp),
    [HISTORY_B]: historyOf(),
    ...script,
  });
  const router = createMemoryRouter(
    [
      { path: "/wallets", Component },
      { path: "/", element: "Another page" },
      { path: "/slow", lazy: () => new Promise<never>(() => {}) },
    ],
    { initialEntries: [address] },
  );
  const { container } = render(
    <QueryClientProvider client={createQueryClient()}>
      <DockContext value={document.body}>
        <RouterProvider router={router} />
      </DockContext>
      <Toaster />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(container.querySelector("[aria-busy=true]")).toBeNull());
  return {
    server,
    address: () => router.state.location.pathname + router.state.location.search,
    /** Does not wait for the next page, because it may take a while. */
    leave: (to = "/", options?: RouterNavigateOptions) =>
      act(async () => {
        void router.navigate(to, options);
        await Promise.resolve();
      }),
  };
}

const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const history = (wallet: string) => screen.getByRole("table", { name: `Transactions in ${wallet}` });
const panel = (name: string) => within(screen.getByRole("dialog", { name }));
const amount = () => screen.getByRole("textbox", { name: "Amount" });
const note = () => screen.getByRole("textbox", { name: "Note (optional)" });
const chosenWallets = () => screen.getAllByRole("combobox").map(({ textContent }) => textContent);
const keysOf = (requests: Request[]) => requests.map((request) => request.headers.get("Idempotency-Key"));

beforeEach(() => {
  openTopUps.clear();
  openTransfers.clear();
  // Panels cover the page, unless a test needs them next to it.
  stubMediaQueries();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  toast.dismiss();
});

describe("the address", () => {
  it("stays plain while the first wallet stands in for a choice", async () => {
    const { address } = await visit("/wallets");

    expect(history("Wallet A")).toBeVisible();
    expect(screen.getByRole("link", { name: /Wallet A/ })).toHaveAttribute("aria-current", "true");
    expect(address()).toBe("/wallets");
  });

  it("forgets a wallet that does not exist", async () => {
    const { address, server } = await visit("/wallets?wallet=gone&page=3");

    expect(history("Wallet A")).toBeVisible();
    expect(address()).toBe("/wallets");
    expect(server.calls).toEqual([WALLETS, HISTORY_A]);
  });

  it("keeps a new wallet while the list does not know it yet", async () => {
    const refreshed = heldBack(listOf(walletA, walletB));
    const { address } = await visit("/wallets", {
      [WALLETS]: [listOf(walletA), refreshed.reply],
      [CREATE]: json(walletB, { status: 201 }),
    });
    await press("New wallet");
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Wallet B{Enter}");
    await waitFor(() => expect(address()).toBe("/wallets?wallet=b"));
    expect(screen.getByText("Wallet B was created.")).toHaveRole("status");
    refreshed.release();

    expect(await screen.findByText("Nothing has happened in this wallet yet.")).toBeVisible();
    expect(address()).toBe("/wallets?wallet=b");
  });

  it("keeps a new wallet when the list cannot be loaded again", async () => {
    const { address } = await visit("/wallets", {
      [WALLETS]: [listOf(walletA), problem(422, "VALIDATION_FAILED")],
      [CREATE]: json(walletB, { status: 201 }),
    });
    await press("New wallet");
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Wallet B{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Title from the server. This page may be out of date.",
    );
    expect(address()).toBe("/wallets?wallet=b");
  });

  it("forgets a page behind the last one, but not the wallet", async () => {
    const { address } = await visit("/wallets?wallet=a&page=9");

    expect(screen.getByText("Sandbox funding")).toBeVisible();
    expect(address()).toBe("/wallets?wallet=a");
  });

  it("names the page of a long history", async () => {
    const transactions = Array.from({ length: 11 }, (_, index) => ({
      ...topUp,
      transactionId: `t${index}`,
      note: `Number ${index + 1}`,
    }));
    const { address } = await visit("/wallets", { [HISTORY_A]: historyOf(...transactions) });

    await press("Next page");

    expect(await screen.findByText("Number 11")).toBeVisible();
    expect(address()).toBe("/wallets?page=2");
  });
});

describe("the history", () => {
  it("never looks as if a declined transfer had moved money", async () => {
    await visit("/wallets", { [HISTORY_A]: historyOf(declined) });

    const row = within(history("Wallet A")).getByRole("row", { name: /Declined/ });

    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual([
      expect.any(String),
      "To Wallet B",
      "Rp250.000",
      "Unchanged",
      "DeclinedInsufficient funds",
      "",
    ]);
  });

  it("can fail without taking the wallets with it", async () => {
    const { server } = await visit("/wallets", {
      [HISTORY_A]: [
        problem(400, "MALFORMED_REQUEST", { detail: "The history is not available." }),
        historyOf(topUp),
      ],
    });

    expect(screen.getByText("The history is not available.")).toBeVisible();
    expect(screen.getByRole("link", { name: /Wallet A/ })).toBeVisible();
    await press("Try again");

    expect(await screen.findByText("Sandbox funding")).toBeVisible();
    expect(server.callsOf(WALLETS)).toHaveLength(1);
  });

  it("moves on to another wallet when this one is gone, for example after a reset in another tab", async () => {
    const { address } = await visit("/wallets?wallet=a", {
      [WALLETS]: [listOf(walletA), listOf(walletB)],
      [HISTORY_A]: problem(404, "WALLET_NOT_FOUND"),
      [HISTORY_B]: historyOf(topUp),
    });

    expect(await screen.findByText("Sandbox funding")).toBeVisible();
    expect(history("Wallet B")).toBeVisible();
    expect(address()).toBe("/wallets");
  });
});

it("shows the wallets that are left when the one to be funded is gone", async () => {
  await visit("/wallets", {
    [WALLETS]: [listOf(walletA), listOf(walletB)],
    [HISTORY_B]: historyOf(topUp),
    [TOP_UP_A]: problem(404, "WALLET_NOT_FOUND"),
  });
  await press("Add funds to Wallet A");

  await userEvent.type(amount(), "50000{Enter}");

  await waitFor(() => expect(history("Wallet B")).toBeVisible());
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(await screen.findByText("This wallet is not available")).toBeVisible();
});

it("shows no old balance as the new one when an earlier attempt had already added the funds", async () => {
  await visit("/wallets", {
    [TOP_UP_A]: [json(funded, { status: 201 }), noConnection(), json(funded, REPLAYED)],
  });
  await press("Add funds to Wallet A");
  await userEvent.type(amount(), "50000{Enter}");
  expect(await screen.findByText("New balance")).toBeVisible();
  await press("Done");

  await press("Add funds to Wallet A");
  await userEvent.type(amount(), "50000{Enter}");
  await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

  expect(await screen.findByRole("heading", { name: "Already added" })).toBeVisible();
  expect(screen.getByText(/^An earlier attempt from .* so no money moved this time\.$/)).toBeVisible();
  expect(screen.queryByText("New balance")).not.toBeInTheDocument();
});

it("offers a top-up without an answer again, but only for the same wallet", async () => {
  await visit("/wallets", { [TOP_UP_A]: noConnection() });
  await press("Add funds to Wallet A");
  await userEvent.type(amount(), "50000{Enter}");
  await screen.findByRole("button", { name: "Try again" });
  await press("Close");

  await press("Add funds to Wallet B");
  expect(amount()).toHaveValue("");
  await press("Close");
  await press("Add funds to Wallet A");
  expect(amount()).toHaveValue("50.000");
  expect(screen.getByRole("button", { name: "Rp100.000" })).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    /^Your attempt from .* got no answer, so the funds may or may not have been added\. Trying again here is safe: they cannot be added twice\. After a reload or in another tab, check the ledger before you add them again\.$/,
  );

  await press("New amount");
  expect(amount()).toHaveValue("");
  expect(amount()).toHaveFocus();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("offers a top-up again whose answer nobody has seen", async () => {
  const { reply, release } = heldBack(json(funded, { status: 201 }));
  const { server, leave } = await visit("/wallets", { [TOP_UP_A]: [reply, json(funded, REPLAYED)] });
  await press("Add funds to Wallet A");
  await userEvent.type(amount(), "50000{Enter}");
  await leave("/", { replace: true });
  release();
  await leave("/wallets");

  await press("Add funds to Wallet A");
  await press("Try again");

  expect(await screen.findByRole("heading", { name: "Already added" })).toBeVisible();
  const [first, second] = keysOf(server.callsOf(TOP_UP_A));
  expect(second).toBe(first);
});

it("leads a new user to a first wallet and then to its funds", async () => {
  const { address } = await visit("/wallets", {
    [WALLETS]: [listOf(), listOf(walletB)],
    [CREATE]: json(walletB, { status: 201 }),
  });
  await press("Create your first wallet");
  expect(screen.queryByRole("button", { name: "Transfer" })).not.toBeInTheDocument();
  await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Wallet B{Enter}");

  expect(await screen.findByText("Nothing has happened in this wallet yet.")).toBeVisible();
  expect(address()).toBe("/wallets?wallet=b");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await press("Add funds");
  expect(screen.getByRole("dialog", { name: "Add funds" })).toHaveTextContent("Wallet B");
});

it("offers a transfer only if there are two wallets", async () => {
  await visit("/wallets", { [WALLETS]: listOf(walletA) });

  expect(screen.getByRole("button", { name: "New wallet" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Transfer" })).not.toBeInTheDocument();
});

describe("a transfer", () => {
  async function fillIn(rupiah: string) {
    await press("Transfer");
    await userEvent.type(amount(), rupiah);
  }

  async function chooseDestination(wallet: string) {
    await userEvent.click(screen.getByRole("combobox", { name: "To" }));
    await userEvent.click(screen.getByRole("option", { name: new RegExp(wallet) }));
  }

  const send = () => userEvent.click(panel("Transfer").getByRole("button", { name: "Transfer" }));

  /** The second click of a double click, which lands on the button that has just taken the place of another one. */
  const secondClick = (name: string) =>
    act(async () => {
      fireEvent.click(screen.getByRole("button", { name }), { detail: 2 });
      await Promise.resolve();
    });

  it("announces an overdraft and sends it anyway", async () => {
    const { server } = await visit("/wallets", { [TRANSFER]: overdraft });
    await fillIn("100000");
    expect(panel("Transfer").getByRole("status")).toHaveTextContent("Rp100.000 available.");
    await userEvent.type(amount(), "{Backspace}1");
    expect(panel("Transfer").getByRole("status")).toHaveTextContent(
      "Rp100.000 is available, so this transfer will",
    );

    await send();

    expect(await screen.findByRole("heading", { name: "Transfer declined" })).toHaveFocus();
    expect(screen.getByText("No funds moved.")).toBeVisible();
    expect(server.callsOf(TRANSFER)).toHaveLength(1);
  });

  it("without an answer can only be repeated as it is, because another one would move the money again", async () => {
    const { server } = await visit("/wallets", {
      [TRANSFER]: [noConnection(), json(posted, { status: 201 })],
    });
    await fillIn("25000");
    await send();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Trying again here is safe: the money cannot move twice. After a reload or in another tab, check the ledger before you send it again.",
    );

    await userEvent.type(note(), "Rent");
    await userEvent.type(amount(), "0");
    // Browsers report this even for a field that cannot be changed.
    await userEvent.paste("99000");
    expect(amount()).toHaveValue("25.000");
    expect(screen.getByRole("combobox", { name: "From" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "To" })).toBeDisabled();
    await press("Try again");

    expect(await screen.findByText("Transfer completed")).toBeVisible();
    expect(screen.queryByText(/earlier attempt/)).not.toBeInTheDocument();
    const [first, repeated] = server.callsOf(TRANSFER);
    expect(await repeated?.text()).toBe(await first?.text());
    expect(keysOf(server.callsOf(TRANSFER))[1]).toBe(keysOf(server.callsOf(TRANSFER))[0]);
  });

  it("cannot be changed while it is on its way", async () => {
    const { reply, release } = heldBack(noConnection());
    await visit("/wallets", { [TRANSFER]: reply });
    await fillIn("25000");
    await send();
    await userEvent.type(amount(), "0");
    await userEvent.paste("99000");
    expect(amount()).toHaveValue("25.000");
    release();

    await screen.findByRole("alert");
    expect(amount()).toHaveValue("25.000");
  });

  it("can be changed again after a clear refusal", async () => {
    await visit("/wallets", { [TRANSFER]: [noConnection(), problem(422, "BALANCE_LIMIT_EXCEEDED")] });
    await fillIn("25000");
    await send();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

    await waitFor(() => expect(amount()).toHaveAccessibleDescription("Detail from the server."));
    await userEvent.type(amount(), "{Backspace}");
    expect(amount()).toHaveValue("2.500");
    // It is clear what became of it, so it is not offered again.
    await press("Cancel");
    await press("Transfer");
    expect(amount()).toHaveValue("");
  });

  it("to a wallet that is gone can be sent to another one", async () => {
    const { server } = await visit("/wallets", {
      [WALLETS]: [listOf(walletA, walletB), listOf(walletA, walletC)],
      [TRANSFER]: [problem(404, "WALLET_NOT_FOUND"), json(posted, { status: 201 })],
    });
    await fillIn("25000");
    await send();

    const destination = screen.getByRole("combobox", { name: "To" });
    await waitFor(() => expect(destination).toHaveTextContent("Choose a wallet"));
    await send();
    expect(destination).toHaveAccessibleDescription("Choose a wallet.");
    expect(destination).toHaveFocus();
    await userEvent.click(destination);
    await userEvent.click(screen.getByRole("option", { name: /Wallet C/ }));
    await send();

    expect(await screen.findByText("Transfer completed")).toBeVisible();
    await expect(server.callsOf(TRANSFER)[1]?.json()).resolves.toMatchObject({ destinationWalletId: "c" });
  });

  it.each([
    ["its destination", "/wallets", "To", [walletA, walletC]],
    ["the wallet in the address", "/wallets?wallet=a", "From", [walletC, walletB]],
  ])("without an answer is repeated as it was, even if %s is gone", async (_, address, label, left) => {
    const { server } = await visit(address, {
      [WALLETS]: [listOf(walletA, walletB), listOf(...left)],
      [HISTORY_C]: historyOf(),
      [TRANSFER]: [noConnection(), problem(404, "WALLET_NOT_FOUND")],
    });
    await fillIn("25000");
    await send();
    const field = () => screen.getByRole("combobox", { name: label });
    await waitFor(() => expect(field()).toHaveTextContent("Choose a wallet"));
    expect(field()).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(field()).toBeEnabled());
    expect(field()).toHaveAccessibleDescription("Choose a wallet.");
    expect(amount()).toHaveValue("25.000");
    const attempts = server.callsOf(TRANSFER);
    const [body, sameBody] = await Promise.all(attempts.map((request) => request.text()));
    const [key, sameKey] = keysOf(attempts);
    expect([sameBody, sameKey]).toEqual([body, key]);
  });

  /** Sends it, but the answer gets lost. */
  async function lose(rupiah: string) {
    await fillIn(rupiah);
    await send();
    await screen.findByRole("button", { name: "Try again" });
  }

  const isRepeated = async (server: Awaited<ReturnType<typeof visit>>["server"]) => {
    const attempts = server.callsOf(TRANSFER);
    const bodies = await Promise.all(attempts.map((request) => request.text()));
    return new Set(keysOf(attempts)).size === 1 && new Set(bodies).size === 1;
  };

  it("without an answer is offered again when somebody comes back later", async () => {
    const { server, leave } = await visit("/wallets", {
      [TRANSFER]: [noConnection(), json(posted, REPLAYED)],
    });
    await press("Transfer");
    await userEvent.type(note(), "Rent");
    await userEvent.type(amount(), "25000");
    await send();
    await screen.findByRole("button", { name: "Try again" });
    await press("Close");
    await leave();
    await leave("/wallets?wallet=b");

    await press("Transfer");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^Your attempt from .* got no answer, so this transfer may or may not have gone through\. Trying again here is safe: the money cannot move twice\. After a reload or in another tab, check the ledger before you send it again\.$/,
    );
    await userEvent.type(note(), " in March");
    expect([amount(), note()].map((field) => (field as HTMLInputElement).value)).toEqual(["25.000", "Rent"]);
    expect(screen.getByRole("combobox", { name: "From" })).toHaveTextContent("Wallet A");
    await press("Try again");

    expect(await screen.findByRole("heading", { name: "Already completed" })).toHaveFocus();
    expect(screen.getByText(/^An earlier attempt/)).toHaveTextContent(
      `An earlier attempt from ${formatTime(posted.createdAt)} had already gone through, so no money moved this time. The balances below are from that moment.`,
    );
    expect(await isRepeated(server)).toBe(true);
  });

  it("whose answer nobody has seen is offered again, for example after signing in again", async () => {
    const { reply, release } = heldBack(json(posted, { status: 201 }));
    const { server, leave } = await visit("/wallets", { [TRANSFER]: [reply, json(posted, REPLAYED)] });
    await fillIn("25000");
    await send();
    await leave("/", { replace: true });
    release();
    await leave("/wallets");

    await press("Transfer");
    await press("Try again");

    expect(await screen.findByRole("heading", { name: "Already completed" })).toBeVisible();
    expect(await isRepeated(server)).toBe(true);
  });

  it("keeps its key when the answer to an older attempt arrives in the meantime", async () => {
    const older = heldBack(json(posted, { status: 201 }));
    const newer = heldBack(noConnection());
    const { server, leave } = await visit("/wallets", {
      [TRANSFER]: [older.reply, newer.reply, json(posted, REPLAYED)],
    });
    await fillIn("25000");
    await send();
    await leave("/", { replace: true });
    await leave("/wallets");
    await press("Transfer");
    await press("Try again");
    await waitFor(() => expect(server.callsOf(TRANSFER)).toHaveLength(2));
    // Nobody knows yet whether this attempt gets an answer, so the form does not change.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await press("New transfer");
    expect(amount()).toHaveValue("25.000");
    older.release();
    newer.release();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { name: "Already completed" })).toBeVisible();
    expect(await isRepeated(server)).toBe(true);
  });

  it("that was left behind is recognized when somebody sends it again", async () => {
    const { server, leave } = await visit("/wallets", {
      [TRANSFER]: [noConnection(), json(posted, { status: 201 }), json(posted, REPLAYED)],
    });
    await lose("25000");
    await press("New transfer");
    expect(amount()).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.type(amount(), "10000");
    await send();
    await screen.findByRole("heading", { name: "Transfer completed" });
    await leave();
    await leave("/wallets");

    await fillIn("25000");
    await send();

    expect(await screen.findByRole("heading", { name: "Already completed" })).toBeVisible();
    const [first, other, last] = keysOf(server.callsOf(TRANSFER));
    expect(last).toBe(first);
    expect(other).not.toBe(first);
  });

  it.each([
    ["source", "From", [walletC, walletB], ["Wallet C", "Wallet B"]],
    ["destination", "To", [walletA, walletC], ["Wallet A", "Wallet C"]],
  ])("is not offered again when its %s is gone", async (_, label, left, choice) => {
    await visit("/wallets", {
      [WALLETS]: [listOf(walletA, walletB), listOf(...left)],
      [HISTORY_C]: historyOf(),
      [TRANSFER]: noConnection(),
    });
    await lose("25000");
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: label })).toHaveTextContent("Choose a wallet"),
    );
    await press("Close");
    await press("Transfer");

    expect(chosenWallets()).toEqual(choice);
    expect(amount()).toHaveValue("");
  });

  it("that is set aside makes room for one from the wallet on the page", async () => {
    const { leave } = await visit("/wallets", {
      [WALLETS]: listOf(walletA, walletB, walletC),
      [HISTORY_C]: historyOf(),
      [TRANSFER]: noConnection(),
    });
    await press("Transfer");
    await chooseDestination("Wallet B");
    await userEvent.type(amount(), "25000");
    await send();
    await screen.findByRole("button", { name: "Try again" });
    await press("Close");
    await leave("/wallets?wallet=c");
    await press("Transfer");
    expect(chosenWallets()).toEqual(["Wallet A", "Wallet B"]);

    await press("New transfer");

    expect(chosenWallets()).toEqual(["Wallet C", "Choose a wallet"]);
    expect(amount()).toHaveValue("");
  });

  it("stays open when the button that sets it aside is clicked twice", async () => {
    await visit("/wallets", { [TRANSFER]: noConnection() });
    await lose("25000");
    await press("New transfer");

    await secondClick("Cancel");

    expect(amount()).toHaveValue("");
    await press("Cancel");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("that had been declined gets a decision of its own when it is sent again", async () => {
    const declinedBefore = problem(422, "INSUFFICIENT_FUNDS", {
      transactionId: "t2",
      requested: 25_000,
      available: 0,
      headers: { "Idempotency-Replayed": "true" },
    });
    const { server } = await visit("/wallets", {
      [TRANSFER]: [
        noConnection(),
        declinedBefore,
        json(posted, { status: 201 }),
        json(posted, { status: 201 }),
      ],
    });
    await lose("25000");
    const titles = new Set<string | null>();
    const observer = new MutationObserver(() =>
      screen.queryAllByRole("heading", { level: 3 }).forEach(({ textContent }) => titles.add(textContent)),
    );
    observer.observe(document.body, { childList: true, subtree: true });

    await press("Try again");

    await screen.findByRole("heading", { name: "Transfer completed" });
    observer.disconnect();
    // Nobody has to see the old refusal.
    expect([...titles]).toEqual(["Transfer completed"]);
    await press("New transfer");
    await userEvent.type(amount(), "25000");
    await send();
    await screen.findByRole("heading", { name: "Transfer completed" });
    const [first, second, third, next] = keysOf(server.callsOf(TRANSFER));
    expect(second).toBe(first);
    expect(new Set([first, third, next]).size).toBe(3);
  });

  it("keeps its result when the button that sent it was clicked twice", async () => {
    await visit("/wallets", { [TRANSFER]: json(posted, { status: 201 }) });
    await fillIn("25000");
    await send();
    await screen.findByRole("heading", { name: "Transfer completed" });

    await secondClick("New transfer");

    expect(screen.getByRole("heading", { name: "Transfer completed" })).toBeVisible();
  });

  it("says that the balances may be out of date until they could be loaded again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await visit("/wallets", {
      [WALLETS]: [listOf(walletA, walletB), problem(429, "RATE_LIMITED")],
      [TRANSFER]: json(posted, { status: 201 }),
    });
    await fillIn("25000");
    await send();
    await screen.findByText("Transfer completed");
    await press("Close");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Title from the server. This page may be out of date.",
    );
    server.on(WALLETS, listOf({ ...walletA, balance: 75_000 }, { ...walletB, balance: 25_000 }));
    await act(() => vi.advanceTimersByTimeAsync(5_000));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Wallet A/ })).toHaveTextContent("Rp75.000");
  });

  it("is answered before another page opens", async () => {
    const { reply, release } = heldBack(json(posted, { status: 201 }));
    const { leave } = await visit("/wallets", { [TRANSFER]: reply });
    await fillIn("25000");
    await send();
    await leave();
    expect(panel("Transfer").getByText("The next page opens as soon as there is an answer.")).toBeVisible();

    release();

    expect(await screen.findByText("Another page")).toBeVisible();
  });

  it.each<[string, Reply, string]>([
    ["was declined", overdraft, "Transfer declined"],
    ["had already gone through", json(posted, REPLAYED), "so no money moved this time"],
    ["has no clear answer", noConnection(), "Trying again here is safe: the money cannot move twice."],
  ])("that %s keeps the page, because somebody has to see that", async (_, reply, message) => {
    const held = heldBack(reply);
    const { address, leave } = await visit("/wallets", { [TRANSFER]: [noConnection(), held.reply] });
    await fillIn("25000");
    await send();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await leave();
    held.release();

    expect(await screen.findByText(new RegExp(message))).toBeVisible();
    await waitFor(() => expect(screen.queryByText(/^The next page/)).not.toBeInTheDocument());
    expect(address()).toBe("/wallets");
    await leave();
    expect(screen.getByText("Another page")).toBeVisible();
  });

  it("is not sent any more when another page is about to open", async () => {
    const { server, leave } = await visit("/wallets", {
      [TRANSFER]: [noConnection(), json(posted, { status: 201 })],
    });
    const notices = () => screen.queryAllByText(/^(Nothing was sent|Not sent again)$/);
    await fillIn("25000");
    await leave("/slow");
    await send();
    await send();
    expect(await screen.findByText("Another page is opening.")).toBeVisible();
    expect(notices().map(({ textContent }) => textContent)).toEqual(["Nothing was sent"]);
    expect(server.callsOf(TRANSFER)).toHaveLength(0);

    // Somebody wants to stay after all. Now it is sent, so the notice would be wrong.
    await leave("/wallets");
    await send();
    await screen.findByRole("button", { name: "Try again" });
    await waitFor(() => expect(notices()).toHaveLength(0));

    await leave("/slow");
    await press("Try again");
    expect(
      await screen.findByText(
        "Another page is opening. The earlier attempt may or may not have gone through.",
      ),
    ).toBeVisible();
    expect(notices().map(({ textContent }) => textContent)).toEqual(["Not sent again"]);
    expect(server.callsOf(TRANSFER)).toHaveLength(1);
  });

  it("does not hold the application back when the user has changed", async () => {
    const { leave } = await visit("/wallets", { [TRANSFER]: heldBack(noConnection()).reply });
    await fillIn("25000");
    await send();
    await leave("/", { replace: true });

    expect(screen.getByText("Another page")).toBeVisible();
  });

  it("goes on between the same wallets", async () => {
    await visit("/wallets?wallet=b", {
      [WALLETS]: listOf(walletA, walletB, walletC),
      [TRANSFER]: json(posted, { status: 201 }),
    });
    await press("Transfer");
    await chooseDestination("Wallet C");
    await userEvent.type(amount(), "25000");
    await send();
    await userEvent.click(await screen.findByRole("button", { name: "New transfer" }));

    expect(amount()).toHaveFocus();
    expect(amount()).toHaveValue("");
    expect(chosenWallets()).toEqual(["Wallet B", "Wallet C"]);
  });
});

describe("the answer to a payment next to the page", () => {
  beforeEach(() => stubMediaQueries("(width >= 75rem)"));

  const send = () =>
    userEvent.click(
      within(screen.getByRole("complementary")).getByRole("button", { name: /^(Transfer|Add funds)$/ }),
    );

  /** Sends a payment again after its answer got lost. The next answer waits until it is released. */
  async function sendAgain(button: string, route: string, reply: Reply) {
    const { reply: heldReply, release } = heldBack(reply);
    const page = await visit("/wallets", { [route]: [noConnection(), heldReply] });
    await press(button);
    await userEvent.type(amount(), "50000");
    await send();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    return { ...page, release };
  }

  const link = () => screen.getByRole("link", { name: /Wallet B/ });

  it("makes room for a new payment when somebody presses the button of the page again", async () => {
    const { release } = await sendAgain("Transfer", TRANSFER, json(posted, REPLAYED));
    release();
    await screen.findByRole("heading", { name: "Already completed" });

    await press("Transfer");

    expect(amount()).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("leaves the focus with somebody who has moved on to the page", async () => {
    const { release } = await sendAgain("Transfer", TRANSFER, overdraft);
    act(() => link().focus());
    release();

    expect(await screen.findByRole("heading", { name: "Transfer declined" })).toBeVisible();
    expect(link()).toHaveFocus();
  });

  it("gets the focus when somebody has only clicked into the panel", async () => {
    const { reply, release } = heldBack(overdraft);
    await visit("/wallets", { [TRANSFER]: reply });
    await press("Transfer");
    await userEvent.type(amount(), "100001");
    await send();
    await userEvent.click(screen.getByText(/^Only Rp100\.000 is available/));
    expect(document.body).not.toHaveFocus();
    release();

    expect(await screen.findByRole("heading", { name: "Transfer declined" })).toHaveFocus();
  });

  it.each([
    ["Transfer", TRANSFER, "Transfer declined", overdraft],
    ["Transfer", TRANSFER, "Already completed", json(posted, REPLAYED)],
    ["Add funds to Wallet A", TOP_UP_A, "Already added", json(funded, REPLAYED)],
  ])(
    "gets the focus when it keeps another page from opening: %s, %s, %s",
    async (button, route, title, reply) => {
      const { leave, release } = await sendAgain(button, route, reply);
      act(() => link().focus());
      await leave();
      release();

      expect(await screen.findByRole("heading", { name: title })).toHaveFocus();
    },
  );
});

it("keeps the panel of a payment open until there is an answer, so the answer cannot appear in another one", async () => {
  const { reply, release } = heldBack(problem(422, "BALANCE_LIMIT_EXCEEDED"));
  await visit("/wallets", { [TOP_UP_A]: reply });
  await press("Add funds to Wallet A");
  await press("Rp50.000");
  await userEvent.click(panel("Add funds").getByRole("button", { name: "Add funds" }));

  await press("Cancel");
  await press("Close");
  await userEvent.keyboard("{Escape}");
  // Next to a docked panel the page can still be used.
  fireEvent.click(screen.getByRole("button", { name: "Add funds to Wallet B", hidden: true }));
  expect(panel("Add funds").getByText("Wallet A")).toBeVisible();

  release();
  expect(await screen.findByRole("alert")).toHaveTextContent("Detail from the server.");
  await press("Close");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("does not say that there is no new wallet when the answer got lost", async () => {
  await visit("/wallets", { [CREATE]: noConnection() });
  await press("New wallet");
  await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Travel{Enter}");

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "LedgerX did not answer, so the wallet may or may not have been created. It is safe to try again: a name can be used only once.",
  );
});

describe("a limit", () => {
  it("of the workspace is explained above the button, because the name is fine", async () => {
    const detail = "You can have up to 20 wallets.";
    await visit("/wallets", { [CREATE]: problem(409, "WALLET_LIMIT_REACHED", { detail }) });
    await press("New wallet");
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Travel{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(detail);
    expect(screen.getByRole("textbox", { name: "Name" })).toBeValid();
  });

  it("of a balance is explained at the amount", async () => {
    const detail = "This would raise a balance above the supported maximum.";
    await visit("/wallets", { [TOP_UP_A]: problem(422, "BALANCE_LIMIT_EXCEEDED", { detail }) });
    await press("Add funds to Wallet A");
    await press("Rp500.000");
    await userEvent.type(amount(), "{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(detail);
    expect(amount()).toHaveAccessibleDescription(detail);
  });
});
