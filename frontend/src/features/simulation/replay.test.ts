import { describe, expect, it } from "vitest";
import type { Replay } from "@/components/transfer-flow/types";
import { lanesOfRun } from "@/features/simulation/lanes";
import { replayOf } from "@/features/simulation/replay";
import { fiftyTransfers, runOf, type RequestSpec } from "@/features/simulation/test-support";
import type { SimulationRun } from "@/lib/api/types";

/** Two transfers compete. The one that lost is answered first, although the ledger decided it last. */
const competing: RequestSpec[] = [
  { outcome: "DECLINED", amount: 80_000, startedMs: 0.3, durationMs: 35.7, decidedMs: 30 },
  { outcome: "COMPLETED", amount: 80_000, startedMs: 0.4, durationMs: 48, decidedMs: 20 },
];

function played(run: SimulationRun): Replay {
  const replay = replayOf(run);
  if (!replay) {
    throw new Error("Expected a replay");
  }
  return replay;
}

describe("replayOf", () => {
  it("plays the decisions of the ledger, not the arrival of the answers", () => {
    const { durationMs, events } = played(runOf({ scenario: "CONCURRENT_TRANSFERS", requests: competing }));

    expect(events.map((event) => event.laneId)).toEqual(["request-2", "request-1"]);
    expect(events[1]?.atMs).toBeCloseTo(durationMs);
    expect(events[0]?.atMs).toBeCloseTo((durationMs * 20) / 30);
  });

  it("moves the balances with the transfer that completed", () => {
    const { events, balances } = played(runOf({ scenario: "CONCURRENT_TRANSFERS", requests: competing }));

    expect(balances).toEqual([{ atMs: events[0]?.atMs, source: 20_000, destination: 80_000 }]);
  });

  it("shows only balances that the ledger recorded, in the order of its decisions", () => {
    const run = fiftyTransfers();
    const { events, balances } = played(run);

    expect(events).toHaveLength(50);
    expect(balances.map(({ source }) => source)).toEqual([
      90_000, 80_000, 70_000, 60_000, 50_000, 40_000, 30_000, 20_000, 10_000, 0,
    ]);
    const recorded = run.requests.flatMap((request) => request.entries.map((entry) => entry.balanceAfter));
    for (const { source, destination } of balances) {
      expect(recorded).toContain(source);
      expect(recorded).toContain(destination);
      expect(source + destination).toBe(100_000);
    }
  });

  it("takes between 0.9 and 1.6 seconds, however long the run was", () => {
    const single = {
      outcome: "COMPLETED",
      amount: 25_000,
      startedMs: 0,
      durationMs: 9,
      decidedMs: 6,
    } as const;
    const timeout = { outcome: "ERROR", amount: 25_000, startedMs: 0, durationMs: 15_000 } as const;

    expect(played(runOf({ scenario: "NORMAL_TRANSFER", requests: [single] })).durationMs).toBe(900);
    expect(played(runOf({ scenario: "NORMAL_TRANSFER", requests: [timeout] })).durationMs).toBe(900);
    expect(played(fiftyTransfers()).durationMs).toBe(1600);
  });

  it("uses the arrival of answers that needed no decision", () => {
    const run = runOf({
      scenario: "DUPLICATE_REQUESTS",
      requests: [
        { outcome: "REPLAYED", amount: 25_000, startedMs: 0.1, durationMs: 39.9 },
        { outcome: "COMPLETED", amount: 25_000, startedMs: 0.2, durationMs: 41, decidedMs: 10 },
        { outcome: "REPLAYED", amount: 25_000, startedMs: 0.3, durationMs: 24.7 },
        { outcome: "REPLAYED", amount: 25_000, startedMs: 0.3, durationMs: 27.7 },
      ],
    });
    const { durationMs, events } = played(run);

    expect(events.map(({ laneId, atMs }) => [laneId, Math.round((atMs / durationMs) * 40)])).toEqual([
      ["forward-COMPLETED", 10],
      ["forward-REPLAYED", 25],
      ["forward-REPLAYED", 28],
      ["forward-REPLAYED", 40],
    ]);
  });

  it("starts a retry only after the crash it follows", () => {
    const run = runOf({
      scenario: "FAILED_TRANSACTION",
      requests: [
        { outcome: "ROLLED_BACK", amount: 40_000, startedMs: 0, durationMs: 31 },
        { outcome: "COMPLETED", amount: 40_000, startedMs: 31.4, durationMs: 22, decidedMs: 40 },
      ],
    });
    const [crash, retry] = played(run).events;

    expect(crash).toMatchObject({ laneId: "request-1", startedMs: 0 });
    expect(retry?.startedMs).toBeGreaterThan(crash?.atMs ?? Number.NaN);
    expect(retry?.atMs).toBeGreaterThan(retry?.startedMs ?? Number.NaN);
  });

  it("follows transfers in both directions", () => {
    const back = { direction: "DESTINATION_TO_SOURCE" } as const;
    const requests: RequestSpec[] = [
      { outcome: "COMPLETED", amount: 5_000, startedMs: 0, durationMs: 20, decidedMs: 12 },
      { outcome: "COMPLETED", amount: 5_000, startedMs: 0, durationMs: 20, decidedMs: 8, ...back },
    ];
    const run = runOf({ scenario: "LEDGER_RECONCILIATION", destination: 100_000, requests });

    expect(played(run).balances.map(({ source, destination }) => [source, destination])).toEqual([
      [105_000, 95_000],
      [100_000, 100_000],
    ]);
  });

  it("orders transfers of the same instant by their ledger entries", () => {
    const same = { outcome: "COMPLETED", amount: 30_000, startedMs: 0, durationMs: 9, decidedMs: 5 } as const;
    const run = runOf({ scenario: "CONCURRENT_TRANSFERS", requests: [same, same] });
    run.requests.reverse();

    const { events, balances } = played(run);
    expect(events.map((event) => event.laneId)).toEqual(["request-1", "request-2"]);
    expect(balances.map(({ source }) => source)).toEqual([70_000, 40_000]);
  });

  it("refers to the lanes of the same run", () => {
    for (const run of [fiftyTransfers(), runOf({ scenario: "CONCURRENT_TRANSFERS", requests: competing })]) {
      const lanes = lanesOfRun(run);
      const { events } = played(run);
      expect(lanes.map(({ id }) => events.filter((event) => event.laneId === id).length)).toEqual(
        lanes.map(({ count }) => count),
      );
    }
  });

  it("keeps a decision that seems to precede the start at the beginning", () => {
    const early = {
      outcome: "COMPLETED",
      amount: 5_000,
      startedMs: 0.2,
      durationMs: 4,
      decidedMs: -0.1,
    } as const;
    const late = {
      outcome: "COMPLETED",
      amount: 5_000,
      startedMs: 0.2,
      durationMs: 9,
      decidedMs: 7,
    } as const;
    const [first] = played(runOf({ scenario: "CONCURRENT_TRANSFERS", requests: [early, late] })).events;

    expect(first).toMatchObject({ startedMs: 0, atMs: 0 });
  });

  it("has nothing to play for a run without results", () => {
    const requests = competing;
    expect(
      replayOf(runOf({ scenario: "CONCURRENT_TRANSFERS", status: "RUNNING", requests })),
    ).toBeUndefined();
    expect(
      replayOf(runOf({ scenario: "CONCURRENT_TRANSFERS", status: "INTERRUPTED", requests })),
    ).toBeUndefined();
    expect(replayOf(runOf({ scenario: "CONCURRENT_TRANSFERS", requests: [] }))).toBeUndefined();
  });

  it("does not play a run whose times make no sense", () => {
    const timeless = { outcome: "COMPLETED", amount: 5_000, startedMs: 0, durationMs: Number.NaN } as const;
    expect(
      replayOf(runOf({ scenario: "CONCURRENT_TRANSFERS", requests: [...competing, timeless] })),
    ).toBeUndefined();
  });

  it("leaves the balances alone when a wallet is missing", () => {
    const run = runOf({ scenario: "CONCURRENT_TRANSFERS", requests: competing });
    run.wallets.pop();
    expect(played(run)).toMatchObject({ balances: [], events: [{}, {}] });
  });
});
