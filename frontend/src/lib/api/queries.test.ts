import { QueryObserver, type QueryClient, type QueryObserverOptions } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { sessionStore } from "@/lib/api/session-store";
import type { SimulationRequest } from "@/lib/api/types";
import {
  badGateway,
  heldBack,
  json,
  noConnection,
  problem,
  scriptFetch,
  sessionOf,
  type Reply,
} from "@/test/scripted-fetch";

const PREVIEW: SimulationRequest = { scenario: "CONCURRENT_TRANSFERS", config: { requestCount: 2 } };
const PAGE = { items: [], page: 0, size: 20, totalItems: 40, totalPages: 2 };

let queryClient: QueryClient;

beforeEach(() => {
  vi.useFakeTimers();
  queryClient = createQueryClient();
  sessionStore.open(sessionOf("ana"));
});

afterEach(() => {
  queryClient.clear();
  sessionStore.close();
  vi.useRealTimers();
});

const wait = (milliseconds: number) => vi.advanceTimersByTimeAsync(milliseconds);

/** Shows a query like a page does. The factories return different kinds of data, which does not matter here. */
async function show(options: object) {
  const observer = new QueryObserver(queryClient, options as QueryObserverOptions);
  const leave = observer.subscribe(() => {});
  await wait(0);
  return {
    leave,
    get result() {
      return observer.getCurrentResult();
    },
    change: (next: object) => observer.setOptions(next as QueryObserverOptions),
  };
}

describe("every query", () => {
  it.each([
    ["GET /api/v1/wallets", walletsQuery()],
    ["GET /api/v1/wallets/w1", walletQuery("w1")],
    [
      "GET /api/v1/wallets/w1/transactions?page=2&size=10",
      walletTransactionsQuery("w1", { page: 2, size: 10 }),
    ],
    [
      "GET /api/v1/ledger/transactions?type=TRANSFER&status=DECLINED&source=SIMULATIONS&runId=r1&query=rent&page=1",
      transactionsQuery({
        type: "TRANSFER",
        status: "DECLINED",
        source: "SIMULATIONS",
        runId: "r1",
        query: "rent",
        page: 1,
      }),
    ],
    ["GET /api/v1/ledger/transactions/t1", transactionQuery("t1")],
    ["GET /api/v1/ledger/reconciliation", reconciliationQuery()],
    ["GET /api/v1/activity?limit=6", activityQuery(6)],
    ["GET /api/v1/sandbox/scenarios", scenariosQuery()],
    ["POST /api/v1/sandbox/simulations/preview", simulationPreviewQuery(PREVIEW)],
    ["GET /api/v1/sandbox/simulations/r1", simulationRunQuery("r1")],
    ["GET /api/v1/system/metrics", metricsQuery()],
    ["GET /actuator/health", healthQuery()],
  ])("sends %s and cancels it when the page is left", async (expected, options) => {
    const server = scriptFetch({ [expected.replace(/\?.*/, "")]: heldBack(json({})).reply });

    const page = await show(options);

    expect(server.requests).toHaveLength(1);
    const { method, url, signal } = server.requests[0] ?? new Request("about:blank");
    expect(`${method} ${url.replace(window.location.origin, "")}`).toBe(expected);
    expect(signal.aborted).toBe(false);
    page.leave();
    expect(signal.aborted).toBe(true);
  });

  it("has a key of its own", () => {
    const options = [
      walletsQuery(),
      walletQuery("1"),
      walletTransactionsQuery("1"),
      walletTransactionsQuery("1", { page: 1 }),
      walletTransactionsQuery("2"),
      transactionsQuery(),
      transactionsQuery({ page: 1 }),
      transactionQuery("1"),
      reconciliationQuery(),
      activityQuery(8),
      activityQuery(50),
      scenariosQuery(),
      simulationPreviewQuery(PREVIEW),
      simulationPreviewQuery({ ...PREVIEW, config: {} }),
      simulationRunQuery("1"),
      metricsQuery(),
      healthQuery(),
    ];

    expect(new Set(options.map(({ queryKey }) => JSON.stringify(queryKey))).size).toBe(options.length);
  });

  it("sends the configuration that is previewed", async () => {
    const server = scriptFetch({ "POST /api/v1/sandbox/simulations/preview": json({}) });

    await show(simulationPreviewQuery(PREVIEW));

    await expect(server.requests[0]?.json()).resolves.toEqual(PREVIEW);
  });
});

describe("a failed query", () => {
  it.each([
    [404, "NOT_FOUND"],
    [429, "RATE_LIMITED"],
  ] as const)("is not repeated when the server refuses with %i", async (status, code) => {
    const server = scriptFetch({ "GET /api/v1/wallets": problem(status, code) });

    const page = await show(walletsQuery());

    expect(page.result.status).toBe("error");
    await wait(60_000);
    expect(server.requests).toHaveLength(1);
  });

  it("is repeated twice with growing pauses otherwise", async () => {
    const server = scriptFetch({ "GET /api/v1/wallets": badGateway() });

    const page = await show(walletsQuery());

    await wait(999);
    expect(server.requests).toHaveLength(1);
    await wait(1);
    expect(server.requests).toHaveLength(2);
    await wait(1_999);
    expect(server.requests).toHaveLength(2);
    await wait(1);
    expect(server.requests).toHaveLength(3);
    expect(page.result.status).toBe("error");
    await wait(60_000);
    expect(server.requests).toHaveLength(3);
  });

  it("is known as failed after a long silence, before anybody waits for the next one", async () => {
    const wallets = json({ wallets: [], totalBalance: 0 });
    const server = scriptFetch({ "GET /api/v1/wallets": [wallets, heldBack(wallets).reply, wallets] });
    const page = await show(walletsQuery());

    void queryClient.invalidateQueries();
    await wait(29_999);
    expect(page.result.status).toBe("success");
    await wait(1);
    expect(page.result.status).toBe("error");
    expect(page.result.data).toBeDefined();

    await wait(5_000);
    expect(page.result.status).toBe("success");
    expect(server.requests).toHaveLength(3);
  });

  it("is repeated when the server says so", async () => {
    const busy = problem(503, "TEMPORARILY_UNAVAILABLE", { headers: { "Retry-After": "4" } });
    const server = scriptFetch({ "GET /api/v1/wallets": [busy, json({ wallets: [], totalBalance: 0 })] });

    const page = await show(walletsQuery());

    await wait(3_999);
    expect(server.requests).toHaveLength(1);
    await wait(1);
    expect(page.result.status).toBe("success");
  });

  it("does not depend on what the browser thinks about the network", async () => {
    scriptFetch({ "GET /api/v1/wallets": json({ wallets: [], totalBalance: 0 }) });
    window.dispatchEvent(new Event("offline"));

    const page = await show(walletsQuery());

    expect(page.result.status).toBe("success");
    window.dispatchEvent(new Event("online"));
  });
});

describe("the health check", () => {
  it.each<[string, Reply, string]>([
    ["UP", json({ status: "UP" }), "online"],
    ["DOWN", json({ status: "DOWN" }, { status: 503 }), "offline"],
    ["an error page of the proxy", badGateway(), "offline"],
    ["the start page of the application", () => new Response("<!doctype html>", { status: 200 }), "offline"],
    ["no answer at all", noConnection(), "offline"],
  ])("understands %s", async (_, reply, status) => {
    scriptFetch({ "GET /actuator/health": reply });

    const page = await show(healthQuery());

    expect(page.result.data).toBe(status);
  });

  it("does not get the access token", async () => {
    const server = scriptFetch({ "GET /actuator/health": json({ status: "UP" }) });

    await show(healthQuery());

    expect(server.requests[0]?.headers.has("Authorization")).toBe(false);
  });

  it("is repeated every 15 seconds", async () => {
    const server = scriptFetch({
      "GET /actuator/health": [json({ status: "UP" }), noConnection(), json({ status: "UP" })],
    });

    const page = await show(healthQuery());

    expect(page.result.data).toBe("online");
    await wait(15_000);
    expect(page.result.data).toBe("offline");
    await wait(15_000);
    expect(page.result.data).toBe("online");
    expect(server.requests).toHaveLength(3);
  });

  it("does not take an old answer for the state of a backend that says nothing", async () => {
    const silence = heldBack(json({ status: "UP" }));
    scriptFetch({ "GET /actuator/health": [json({ status: "UP" }), silence.reply] });

    const page = await show(healthQuery());
    await wait(15_000);
    expect(page.result.data).toBe("online");
    await wait(5_000);

    expect(page.result.data).toBe("offline");
  });
});

describe("polling", () => {
  it("refreshes the metrics every 5 seconds and keeps the last ones while the backend is away", async () => {
    const server = scriptFetch({
      "GET /api/v1/system/metrics": [json({ uptimeSeconds: 10 }), badGateway(), json({ uptimeSeconds: 20 })],
    });

    const page = await show(metricsQuery());

    expect(page.result).toMatchObject({ isError: false, data: { uptimeSeconds: 10 } });
    await wait(5_000);
    expect(page.result).toMatchObject({ isError: true, data: { uptimeSeconds: 10 } });
    await wait(5_000);
    expect(page.result).toMatchObject({ isError: false, data: { uptimeSeconds: 20 } });
    page.leave();
    await wait(60_000);
    expect(server.requests).toHaveLength(3);
  });

  const run = (status: string) => ({ id: "r1", status });

  it.each([
    ["a run", "/api/v1/sandbox/simulations/r1", simulationRunQuery("r1"), run],
    [
      "the activity",
      "/api/v1/activity",
      activityQuery(8),
      (status: string) => ({ items: [run(status), { id: "w1", status: null }] }),
    ],
  ])(
    "refreshes %s every second, but only while a simulation is running",
    async (_, path, options, answer) => {
      const server = scriptFetch({
        [`GET ${path}`]: [json(answer("RUNNING")), json(answer("RUNNING")), json(answer("PASSED"))],
      });

      const page = await show(options);

      expect(server.requests).toHaveLength(1);
      await wait(2_000);
      expect(server.requests).toHaveLength(3);
      expect(page.result.data).toEqual(answer("PASSED"));
      await wait(60_000);
      expect(server.requests).toHaveLength(3);
    },
  );

  it.each([
    ["the wallets", "/api/v1/wallets", walletsQuery()],
    ["the ledger", "/api/v1/ledger/transactions", transactionsQuery()],
    ["the reconciliation", "/api/v1/ledger/reconciliation", reconciliationQuery()],
  ])("does not concern %s", async (_, path, options) => {
    const server = scriptFetch({ [`GET ${path}`]: json({}) });

    await show(options);
    await wait(60_000);

    expect(server.requests).toHaveLength(1);
  });
});

describe("data that is already there", () => {
  const before = { wallets: [], totalBalance: 100_000 };
  const after = { wallets: [], totalBalance: 75_000 };

  it("is loaded again until that works, because it may be out of date", async () => {
    const server = scriptFetch({ "GET /api/v1/wallets": [json(before), problem(500, "INTERNAL_ERROR")] });
    const page = await show(walletsQuery());

    void queryClient.invalidateQueries();
    // The first attempt and two repetitions.
    await wait(3_000);
    expect(server.requests).toHaveLength(4);
    expect(page.result).toMatchObject({ isError: true, data: before });

    server.on("GET /api/v1/wallets", json(after));
    await wait(5_000);
    expect(page.result).toMatchObject({ isError: false, data: after });
    await wait(60_000);
    expect(server.requests).toHaveLength(5);
  });

  it("is not loaded again and again when the server refuses it", async () => {
    const server = scriptFetch({ "GET /api/v1/wallets": [json(before), problem(404, "NOT_FOUND")] });
    const page = await show(walletsQuery());

    void queryClient.invalidateQueries();
    await wait(60_000);

    expect(page.result).toMatchObject({ isError: true, data: before });
    expect(server.requests).toHaveLength(2);
  });

  it.each([
    [
      "page of the ledger",
      transactionsQuery(),
      transactionsQuery({ page: 1 }),
      "GET /api/v1/ledger/transactions",
    ],
    [
      "page of a wallet",
      walletTransactionsQuery("w1"),
      walletTransactionsQuery("w1", { page: 1 }),
      "GET /api/v1/wallets/w1/transactions",
    ],
    [
      "preview",
      simulationPreviewQuery(PREVIEW),
      simulationPreviewQuery({ ...PREVIEW, config: { requestCount: 3 } }),
      "POST /api/v1/sandbox/simulations/preview",
    ],
  ])("stays while the next %s loads", async (_, first, next, route) => {
    scriptFetch({ [route]: [json(PAGE), heldBack(json(PAGE)).reply] });

    const page = await show(first);
    page.change(next);

    expect(page.result).toMatchObject({ data: PAGE, isPlaceholderData: true });
  });

  it("does not move from one wallet to another", async () => {
    scriptFetch({
      "GET /api/v1/wallets/w1/transactions": json(PAGE),
      "GET /api/v1/wallets/w2/transactions": heldBack(json(PAGE)).reply,
    });

    const page = await show(walletTransactionsQuery("w1"));
    page.change(walletTransactionsQuery("w2"));

    expect(page.result).toMatchObject({ data: undefined, status: "pending" });
  });

  it.each([
    ["the wallets", "/api/v1/wallets", walletsQuery(), 2],
    ["a ledger transaction", "/api/v1/ledger/transactions/t1", transactionQuery("t1"), 1],
    ["a finished run", "/api/v1/sandbox/simulations/r1", simulationRunQuery("r1"), 1],
  ])("is loaded again only if it can change: %s", async (_, path, options, requests) => {
    const server = scriptFetch({ [`GET ${path}`]: json({ status: "PASSED" }) });

    (await show(options)).leave();
    await wait(60_000);
    await show(options);

    expect(server.requests).toHaveLength(requests);
  });
});
