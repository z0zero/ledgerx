import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, BackendUnreachableError } from "@/lib/api/client";
import { unanswered } from "@/lib/api/idempotency";
import {
  useCreateWallet,
  useResetSandbox,
  useRunSimulation,
  useTopUp,
  useTransfer,
  type Transfer,
} from "@/lib/api/mutations";
import {
  activityQuery,
  healthQuery,
  metricsQuery,
  reconciliationQuery,
  scenariosQuery,
  simulationPreviewQuery,
  simulationRunQuery,
  transactionQuery,
  transactionsQuery,
  walletQuery,
  walletsQuery,
  walletTransactionsQuery,
} from "@/lib/api/queries";
import { createQueryClient } from "@/lib/api/query-client";
import type { SimulationRequest } from "@/lib/api/types";
import { badGateway, json, noConnection, problem, scriptFetch } from "@/test/scripted-fetch";

const TRANSFER: Transfer = { sourceWalletId: "a", destinationWalletId: "b", amount: 80_000 };
const SIMULATION: SimulationRequest = { scenario: "CONCURRENT_TRANSFERS", config: {} };

const declinedWith = (headers?: Record<string, string>) =>
  problem(422, "INSUFFICIENT_FUNDS", {
    detail: "Only Rp20.000 was available for this Rp80.000 transfer.",
    transactionId: "t1",
    requested: 80_000,
    available: 20_000,
    headers,
  });
const declined = declinedWith();

const cached = {
  wallets: walletsQuery(),
  "wallet a": walletQuery("a"),
  "history of a": walletTransactionsQuery("a", { page: 1 }),
  "wallet b": walletQuery("b"),
  "history of b": walletTransactionsQuery("b"),
  "wallet c": walletQuery("c"),
  "history of c": walletTransactionsQuery("c"),
  ledger: transactionsQuery(),
  "filtered ledger": transactionsQuery({ status: "DECLINED" }),
  "ledger transaction": transactionQuery("t0"),
  reconciliation: reconciliationQuery(),
  activity: activityQuery(8),
  scenarios: scenariosQuery(),
  preview: simulationPreviewQuery(SIMULATION),
  "older run": simulationRunQuery("r0"),
  metrics: metricsQuery(),
  health: healthQuery(),
};

let queryClient: QueryClient;

beforeEach(() => {
  unanswered.clear();
  queryClient = createQueryClient();
  for (const { queryKey } of Object.values(cached)) {
    queryClient.setQueryData(queryKey as readonly unknown[], {});
  }
});

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

/** Runs a mutation like a form does and returns its result or its error. */
function mount<Input, Answer>(useMutationHook: () => { mutateAsync: (input: Input) => Promise<Answer> }) {
  const { result } = renderHook(useMutationHook, { wrapper });
  return (input: Input) => result.current.mutateAsync(input).catch((error: unknown) => error);
}

const outdated = () =>
  Object.entries(cached)
    .filter(([, { queryKey }]) => queryClient.getQueryState(queryKey)?.isInvalidated)
    .map(([name]) => name);

const TOP_UP_AFFECTS = [
  "wallets",
  "wallet a",
  "history of a",
  "ledger",
  "filtered ledger",
  "reconciliation",
  "activity",
];
const TRANSFER_AFFECTS = [
  "wallets",
  "wallet a",
  "history of a",
  "wallet b",
  "history of b",
  "ledger",
  "filtered ledger",
  "reconciliation",
  "activity",
];
const RUN_AFFECTS = ["ledger", "filtered ledger", "reconciliation", "activity"];

describe("every write outdates exactly what it changes", () => {
  const writes: [name: string, route: string, write: () => Promise<unknown>, affected: string[]][] = [
    [
      "a new wallet",
      "POST /api/v1/wallets",
      () => mount(useCreateWallet)({ name: "Travel" }),
      ["wallets", "reconciliation", "activity"],
    ],
    [
      "a top-up",
      "POST /api/v1/wallets/a/top-ups",
      () => mount(useTopUp)({ walletId: "a", amount: 1 }),
      TOP_UP_AFFECTS,
    ],
    ["a transfer", "POST /api/v1/transfers", () => mount(useTransfer)(TRANSFER), TRANSFER_AFFECTS],
    [
      "a simulation",
      "POST /api/v1/sandbox/simulations",
      () => mount(useRunSimulation)(SIMULATION),
      RUN_AFFECTS,
    ],
  ];

  it.each(writes)("%s", async (_, route, write, affected) => {
    scriptFetch({ [route]: json({ id: "new" }, { status: 201 }) });

    await write();

    expect(outdated()).toEqual(affected);
  });

  it.each(writes)("%s that may have worked", async (_, route, write, affected) => {
    scriptFetch({ [route]: noConnection() });

    await expect(write()).resolves.toBeInstanceOf(BackendUnreachableError);

    expect(outdated()).toEqual(affected);
  });

  it.each(writes)("%s that was refused changes nothing", async (_, route, write) => {
    scriptFetch({ [route]: problem(400, "VALIDATION_FAILED") });

    await expect(write()).resolves.toBeInstanceOf(ApiError);

    expect(outdated()).toEqual([]);
  });

  it("a transfer to a wallet that is gone, because the page should not have offered it", async () => {
    scriptFetch({ "POST /api/v1/transfers": problem(404, "WALLET_NOT_FOUND") });

    await expect(mount(useTransfer)(TRANSFER)).resolves.toBeInstanceOf(ApiError);

    expect(outdated()).toEqual(TRANSFER_AFFECTS);
  });

  it("a declined transfer, because it is part of the history", async () => {
    scriptFetch({ "POST /api/v1/transfers": declined });

    await mount(useTransfer)(TRANSFER);

    expect(outdated()).toEqual(TRANSFER_AFFECTS);
  });
});

describe("a transfer", () => {
  it("is posted", async () => {
    const transaction = { id: "t1", status: "POSTED" };
    const server = scriptFetch({ "POST /api/v1/transfers": json(transaction, { status: 201 }) });

    await expect(mount(useTransfer)({ ...TRANSFER, note: "Rent" })).resolves.toEqual({
      status: "POSTED",
      transaction,
      isReplay: false,
    });

    await expect(server.requests[0]?.json()).resolves.toEqual({ ...TRANSFER, note: "Rent" });
  });

  const REPLAYED = { "Idempotency-Replayed": "true" };
  const postedBefore = json({ id: "t1" }, { status: 201, headers: REPLAYED });

  it("is recognized when an earlier attempt had already been posted", async () => {
    scriptFetch({ "POST /api/v1/transfers": [noConnection(), postedBefore] });
    const transfer = mount(useTransfer);

    await transfer(TRANSFER);

    await expect(transfer(TRANSFER)).resolves.toMatchObject({ status: "POSTED", isReplay: true });
  });

  it.each([
    ["posted", postedBefore, "POSTED"],
    ["declined", declinedWith(REPLAYED), "DECLINED"],
  ])("that was %s has one result, even if the browser had to send it twice", async (_, reply, status) => {
    const server = scriptFetch({ "POST /api/v1/transfers": reply });

    await expect(mount(useTransfer)(TRANSFER)).resolves.toMatchObject({ status, isReplay: false });

    expect(server.requests).toHaveLength(1);
  });

  it("is declined, which is a result and not an error", async () => {
    scriptFetch({ "POST /api/v1/transfers": declined });

    await expect(mount(useTransfer)(TRANSFER)).resolves.toEqual({
      status: "DECLINED",
      transactionId: "t1",
      requested: 80_000,
      available: 20_000,
      detail: "Only Rp20.000 was available for this Rp80.000 transfer.",
      isReplay: false,
    });
  });

  it("fails with every other refusal", async () => {
    scriptFetch({ "POST /api/v1/transfers": problem(422, "BALANCE_LIMIT_EXCEEDED") });

    await expect(mount(useTransfer)(TRANSFER)).resolves.toMatchObject({
      problem: { code: "BALANCE_LIMIT_EXCEEDED" },
    });
  });
});

describe("idempotency keys", () => {
  const posted = json({ id: "t1" }, { status: 201 });

  function keysOf({ requests }: { requests: Request[] }) {
    return requests.map(({ headers }) => headers.get("Idempotency-Key"));
  }

  it("stay the same for a transfer until the server has decided", async () => {
    const server = scriptFetch({
      "POST /api/v1/transfers": [
        noConnection(),
        badGateway(),
        problem(503, "TEMPORARILY_UNAVAILABLE"),
        posted,
      ],
    });
    const transfer = mount(useTransfer);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await transfer({ ...TRANSFER });
    }

    const [first, second, third, fourth, next] = keysOf(server);
    expect(first).toMatch(/^[A-Za-z0-9._:-]{8,80}$/);
    expect([second, third, fourth]).toEqual([first, first, first]);
    expect(next).not.toBe(first);
  });

  it("are replaced after a declined transfer, because the next one may be covered", async () => {
    const server = scriptFetch({ "POST /api/v1/transfers": [declined, posted] });
    const transfer = mount(useTransfer);

    await transfer(TRANSFER);
    await expect(transfer(TRANSFER)).resolves.toMatchObject({ status: "POSTED" });

    const [first, second] = keysOf(server);
    expect(second).not.toBe(first);
  });

  it("are replaced when the ledger only repeats an old refusal, because the wallet may have been funded", async () => {
    const repeated = declinedWith({ "Idempotency-Replayed": "true" });
    const server = scriptFetch({ "POST /api/v1/transfers": [noConnection(), repeated, posted] });
    const transfer = mount(useTransfer);

    await transfer(TRANSFER);
    await expect(transfer(TRANSFER)).resolves.toMatchObject({ status: "POSTED", isReplay: false });

    const [first, second, third] = keysOf(server);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });

  it.each<[string, Partial<Transfer>]>([
    ["amount", { amount: 1 }],
    ["source", { sourceWalletId: "c" }],
    ["destination", { destinationWalletId: "c" }],
    ["note", { note: "Rent" }],
  ])("are replaced when the %s changes", async (_, change) => {
    const server = scriptFetch({ "POST /api/v1/transfers": noConnection() });
    const transfer = mount(useTransfer);

    await transfer(TRANSFER);
    await transfer({ ...TRANSFER, ...change });

    const [first, second] = keysOf(server);
    expect(second).not.toBe(first);
  });

  it("work the same way for top-ups", async () => {
    const server = scriptFetch({
      "POST /api/v1/wallets/a/top-ups": noConnection(),
      "POST /api/v1/wallets/b/top-ups": posted,
    });
    const topUp = mount(useTopUp);

    await topUp({ walletId: "a", amount: 50_000 });
    await topUp({ walletId: "a", amount: 50_000 });
    await topUp({ walletId: "b", amount: 50_000 });

    const [first, second, third] = keysOf(server);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });

  it("are not sent again by themselves", async () => {
    const server = scriptFetch({ "POST /api/v1/transfers": problem(503, "TEMPORARILY_UNAVAILABLE") });

    await mount(useTransfer)(TRANSFER);

    expect(server.requests).toHaveLength(1);
  });
});

describe("a simulation", () => {
  it("does not have to be loaded again", async () => {
    const run = { id: "r1", status: "PASSED" };
    scriptFetch({ "POST /api/v1/sandbox/simulations": json(run, { status: 201 }) });

    await mount(useRunSimulation)(SIMULATION);

    expect(queryClient.getQueryData(simulationRunQuery("r1").queryKey)).toEqual(run);
  });

  describe("while others are running", () => {
    const START = "POST /api/v1/sandbox/simulations";
    const busy = problem(429, "SANDBOX_BUSY", { headers: { "Retry-After": "2" } });

    beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true }));
    afterEach(() => void vi.useRealTimers());

    it("waits for as long as the server asks for", async () => {
      const run = { id: "r1", status: "PASSED" };
      const server = scriptFetch({ [START]: [busy, json(run, { status: 201 })] });

      const answer = mount(useRunSimulation)(SIMULATION);
      await vi.advanceTimersByTimeAsync(1_900);
      expect(server.requests).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(200);

      await expect(answer).resolves.toEqual(run);
      expect(server.requests).toHaveLength(2);
    });

    it("gives up after three attempts", async () => {
      const server = scriptFetch({ [START]: busy });

      const answer = mount(useRunSimulation)(SIMULATION);
      await vi.advanceTimersByTimeAsync(10_000);

      await expect(answer).resolves.toBeInstanceOf(ApiError);
      expect(server.requests).toHaveLength(3);
    });
  });
});

describe("a reset", () => {
  it("leaves nothing of the old workspace", async () => {
    scriptFetch({ "POST /api/v1/sandbox/reset": json({ wallets: [], totalBalance: 0 }) });
    const { result } = renderHook(useResetSandbox, { wrapper });

    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it("keeps the data when a simulation is still running", async () => {
    scriptFetch({ "POST /api/v1/sandbox/reset": problem(409, "SIMULATION_IN_PROGRESS") });
    const { result } = renderHook(useResetSandbox, { wrapper });

    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryCache().getAll()).toHaveLength(Object.keys(cached).length);
    expect(outdated()).toEqual([]);
  });

  it("does not trust the data when nobody knows whether it worked", async () => {
    scriptFetch({ "POST /api/v1/sandbox/reset": noConnection() });
    const { result } = renderHook(useResetSandbox, { wrapper });

    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(outdated()).toEqual(Object.keys(cached));
  });
});
