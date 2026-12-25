import { describe, expect, it } from "vitest";
import type { FlowLane } from "@/components/transfer-flow/types";
import { lanesOfPreview, lanesOfRun, walletsOfPreview, walletsOfRun } from "@/features/simulation/lanes";
import { fiftyTransfers, previewOf, runOf, type RequestSpec } from "@/features/simulation/test-support";
import type { Outcome } from "@/lib/api/types";

function texts(lanes: FlowLane[]) {
  return lanes.map(({ kind, direction, count, label }) => [kind, direction, label(count)]);
}

function transfers(count: number, spec: Partial<RequestSpec> = {}): RequestSpec[] {
  return Array.from({ length: count }, (_, index) => ({
    outcome: "COMPLETED",
    amount: 5_000,
    startedMs: 0,
    durationMs: 20 + index,
    decidedMs: spec.outcome === undefined || spec.outcome === "DECLINED" ? 10 + index : undefined,
    ...spec,
  }));
}

describe("lanesOfPreview", () => {
  it("draws one line per request for up to three requests", () => {
    const preview = previewOf({
      scenario: "CONCURRENT_TRANSFERS",
      lanes: [{ direction: "SOURCE_TO_DESTINATION", count: 2, amount: 80_000 }],
    });
    expect(texts(lanesOfPreview(preview))).toEqual([
      ["planned", "forward", "Rp80.000"],
      ["planned", "forward", "Rp80.000"],
    ]);
  });

  it("groups more requests by direction and amount", () => {
    const preview = previewOf({
      scenario: "LEDGER_RECONCILIATION",
      lanes: [
        { direction: "SOURCE_TO_DESTINATION", count: 10, amount: 5_000 },
        { direction: "DESTINATION_TO_SOURCE", count: 10, amount: 5_000 },
      ],
    });
    expect(texts(lanesOfPreview(preview))).toEqual([
      ["planned", "forward", "10 × Rp5.000"],
      ["planned", "backward", "10 × Rp5.000"],
    ]);
  });

  it("shows different amounts of the same direction side by side", () => {
    const preview = previewOf({
      scenario: "DUPLICATE_REQUESTS",
      lanes: [
        { direction: "SOURCE_TO_DESTINATION", count: 1, amount: 25_000 },
        { direction: "SOURCE_TO_DESTINATION", count: 4, amount: 26_000 },
      ],
    });
    expect(texts(lanesOfPreview(preview))).toEqual([
      ["planned", "forward", "Rp25.000"],
      ["planned", "forward", "4 × Rp26.000"],
    ]);
  });

  it("names requests that move no money", () => {
    const preview = previewOf({
      scenario: "UNAUTHORIZED_ACCESS",
      lanes: [
        { direction: "SOURCE_TO_DESTINATION", count: 2, amount: null },
        { direction: "SOURCE_TO_DESTINATION", count: 3, amount: 50_000 },
      ],
    });
    expect(texts(lanesOfPreview(preview))).toEqual([
      ["planned", "forward", "2 read requests"],
      ["planned", "forward", "3 × Rp50.000"],
    ]);
  });

  it("gives every line an id of its own", () => {
    const lanes = [
      { direction: "SOURCE_TO_DESTINATION", count: 2, amount: 5_000 },
      { direction: "DESTINATION_TO_SOURCE", count: 1, amount: 5_000 },
    ] as const;
    const ids = lanesOfPreview(previewOf({ scenario: "LEDGER_RECONCILIATION", lanes: [...lanes] })).map(
      (lane) => lane.id,
    );
    expect(ids).toEqual(["request-1", "request-2", "request-3"]);
  });
});

describe("lanesOfRun", () => {
  it("draws what went through above what did not, because two requests that overlap have no order", () => {
    const run = runOf({
      scenario: "CONCURRENT_TRANSFERS",
      requests: [
        { outcome: "DECLINED", amount: 80_000, startedMs: 0.3, durationMs: 48, decidedMs: 31 },
        { outcome: "COMPLETED", amount: 80_000, startedMs: 0.4, durationMs: 42, decidedMs: 20 },
      ],
    });
    expect(texts(lanesOfRun(run))).toEqual([
      ["completed", "forward", "Rp80.000"],
      ["declined", "forward", "Declined"],
    ]);
  });

  it("groups 50 requests by outcome and counts them up", () => {
    const [completed, declined, ...others] = lanesOfRun(fiftyTransfers());
    expect(others).toEqual([]);
    expect(completed).toMatchObject({ kind: "completed", count: 10 });
    expect([1, 2, 10].map((decided) => completed?.label(decided))).toEqual([
      "Rp10.000",
      "2 × Rp10.000",
      "10 × Rp10.000",
    ]);
    expect(declined).toMatchObject({ kind: "declined", count: 40 });
    expect([1, 40].map((decided) => declined?.label(decided))).toEqual(["1 declined", "40 declined"]);
  });

  it("does not tell how a request ends before it is decided", () => {
    const run = runOf({
      scenario: "CONCURRENT_TRANSFERS",
      requests: [
        ...transfers(1, { amount: 80_000 }),
        ...transfers(1, { amount: 80_000, outcome: "DECLINED" }),
      ],
    });
    expect(lanesOfRun(run).map((lane) => [lane.label(0), lane.label(1)])).toEqual([
      ["Rp80.000", "Rp80.000"],
      ["Rp80.000", "Declined"],
    ]);

    const probe = runOf({
      scenario: "UNAUTHORIZED_ACCESS",
      requests: transfers(1, { outcome: "BLOCKED", amount: null, direction: null }),
    });
    expect(lanesOfRun(probe).map((lane) => [lane.label(0), lane.label(1)])).toEqual([
      ["1 read request", "Blocked"],
    ]);
  });

  it("shows duplicates as replays of the one payment", () => {
    const run = runOf({
      scenario: "DUPLICATE_REQUESTS",
      requests: [...transfers(4, { outcome: "REPLAYED" }), ...transfers(1, { amount: 25_000 })],
    });
    expect(texts(lanesOfRun(run))).toEqual([
      ["completed", "forward", "Rp25.000"],
      ["replayed", "forward", "4 replayed"],
    ]);
  });

  it("keeps opposite directions apart", () => {
    const back = { direction: "DESTINATION_TO_SOURCE" } as const;
    const run = runOf({
      scenario: "LEDGER_RECONCILIATION",
      destination: 100_000,
      requests: [
        ...transfers(2),
        ...transfers(3, back),
        ...transfers(1, { outcome: "DECLINED" }),
        ...transfers(2, { outcome: "DECLINED", ...back }),
      ],
    });
    expect(texts(lanesOfRun(run))).toEqual([
      ["completed", "forward", "2 × Rp5.000"],
      ["completed", "backward", "3 × Rp5.000"],
      ["declined", "forward", "1 declined"],
      ["declined", "backward", "2 declined"],
    ]);
  });

  it("shows a crash and the retry that followed", () => {
    const run = runOf({
      scenario: "FAILED_TRANSACTION",
      requests: [
        { outcome: "ROLLED_BACK", amount: 40_000, startedMs: 0, durationMs: 31 },
        { outcome: "COMPLETED", amount: 40_000, startedMs: 31.4, durationMs: 22, decidedMs: 40 },
      ],
    });
    expect(texts(lanesOfRun(run))).toEqual([
      ["rolled-back", "forward", "Rolled back"],
      ["completed", "forward", "Rp40.000"],
    ]);
  });

  it("puts all blocked attempts in one line, also the ones that only read", () => {
    const run = runOf({
      scenario: "UNAUTHORIZED_ACCESS",
      requests: [
        ...transfers(2, { outcome: "BLOCKED", amount: null, direction: null }),
        ...transfers(3, { outcome: "BLOCKED", amount: 50_000 }),
      ],
    });
    expect(texts(lanesOfRun(run))).toEqual([["blocked", "forward", "5 blocked"]]);
  });

  it("keeps unexpected errors apart from declined transfers", () => {
    const run = runOf({
      scenario: "CONCURRENT_TRANSFERS",
      status: "FAILED",
      requests: [
        ...transfers(1),
        ...transfers(2, { outcome: "DECLINED" }),
        ...transfers(2, { outcome: "ERROR" }),
      ],
    });
    expect(texts(lanesOfRun(run))).toEqual([
      ["completed", "forward", "Rp5.000"],
      ["declined", "forward", "2 declined"],
      ["error", "forward", "2 errors"],
    ]);
  });

  it("draws an unknown outcome as an error", () => {
    const run = runOf({
      scenario: "NORMAL_TRANSFER",
      requests: transfers(1, { outcome: "SETTLED_LATER" as Outcome }),
    });
    expect(texts(lanesOfRun(run))).toEqual([["error", "forward", "Unknown"]]);
  });

  it("only counts completed requests that moved different amounts", () => {
    const run = runOf({
      scenario: "DUPLICATE_REQUESTS",
      requests: [...transfers(3), ...transfers(1, { amount: 6_000 })],
    });
    expect(texts(lanesOfRun(run))).toEqual([["completed", "forward", "4 completed"]]);
  });

  it.each([
    ["RUNNING", "In progress"],
    ["INTERRUPTED", "Interrupted"],
  ] as const)("gives no hint of a result while a run is %s", (status, label) => {
    const run = runOf({ scenario: "CONCURRENT_TRANSFERS", status, requests: transfers(5) });
    expect(texts(lanesOfRun(run))).toEqual([["planned", "forward", label]]);
  });
});

describe("wallets", () => {
  it("shows the planned balances", () => {
    const preview = previewOf({ scenario: "NORMAL_TRANSFER", lanes: [] });
    expect(walletsOfPreview(preview)).toEqual({
      source: { name: "Wallet A", balance: 100_000 },
      destination: { name: "Wallet B", balance: 0 },
    });
  });

  it("shows the final balances next to the ones before the run", () => {
    expect(walletsOfRun(fiftyTransfers())).toEqual({
      source: { name: "Wallet A", balance: 0, before: 100_000 },
      destination: { name: "Wallet B", balance: 100_000, before: 0 },
    });
  });

  it.each(["RUNNING", "INTERRUPTED"] as const)("claims no final balances while a run is %s", (status) => {
    const run = runOf({ scenario: "NORMAL_TRANSFER", status, requests: transfers(1) });
    expect(walletsOfRun(run).source).toEqual({ name: "Wallet A", balance: 100_000 });
  });

  it("tells when a wallet belongs to somebody else", () => {
    const preview = previewOf({ scenario: "UNAUTHORIZED_ACCESS", lanes: [] });
    preview.wallets = [{ role: "SOURCE", name: "Private wallet", owner: "ANOTHER_USER", balance: 100_000 }];
    expect(walletsOfPreview(preview).source).toEqual({
      name: "Private wallet",
      owner: "Another user",
      balance: 100_000,
    });
  });

  it("invents no balance for data that is missing", () => {
    const run = runOf({ scenario: "NORMAL_TRANSFER", requests: transfers(1) });
    run.wallets = run.wallets
      .filter((wallet) => wallet.role === "SOURCE")
      .map((wallet) => ({ ...wallet, balanceAfter: null }));
    expect(walletsOfRun(run)).toEqual({
      source: { name: "Wallet A", balance: Number.NaN, before: 100_000 },
      destination: { name: "Destination wallet", balance: Number.NaN },
    });
  });
});
