import { describe, expect, it } from "vitest";
import {
  observedOrder,
  outcomeCount,
  outcomeGroups,
  presentOutcome,
  requestName,
} from "@/features/simulation/outcomes";
import { fiftyTransfers, runOf, type RequestSpec } from "@/features/simulation/test-support";
import type { Outcome, SimulationRun } from "@/lib/api/types";

const transfer: RequestSpec = {
  outcome: "COMPLETED",
  amount: 25_000,
  startedMs: 0,
  durationMs: 20,
  decidedMs: 10,
};

function namesOf(run: SimulationRun) {
  return run.requests.map((request) => requestName(request, run));
}

describe("presentOutcome", () => {
  it.each([
    ["COMPLETED", "success", "Completed"],
    ["REPLAYED", "accent", "Replayed"],
    ["DECLINED", "warning", "Declined"],
    ["REJECTED", "warning", "Rejected"],
    ["BLOCKED", "warning", "Blocked"],
    ["ROLLED_BACK", "danger", "Rolled back"],
    ["ERROR", "danger", "Error"],
  ] as const)("shows %s in the tone %s as %s", (outcome, tone, label) => {
    expect(presentOutcome(outcome)).toMatchObject({ tone, label });
  });

  it("never presents an outcome it does not know as a success", () => {
    expect(presentOutcome("SETTLED_LATER" as Outcome)).toMatchObject({ tone: "danger", label: "Unknown" });
  });

  it("counts outcomes in words", () => {
    expect(outcomeCount("DECLINED", 40)).toBe("40 declined");
    expect(outcomeCount("ROLLED_BACK", 1)).toBe("1 rolled back");
    expect(outcomeCount("ERROR", 1)).toBe("1 error");
    expect(outcomeCount("ERROR", 3)).toBe("3 errors");
  });
});

describe("requestName", () => {
  it("uses letters for up to four requests and numbers above", () => {
    const four = Array.from({ length: 4 }, () => transfer);
    expect(namesOf(runOf({ scenario: "CONCURRENT_TRANSFERS", requests: four }))).toEqual([
      "Request A",
      "Request B",
      "Request C",
      "Request D",
    ]);
    const five = namesOf(runOf({ scenario: "CONCURRENT_TRANSFERS", requests: [...four, transfer] }));
    expect(five).toEqual(["Request 1", "Request 2", "Request 3", "Request 4", "Request 5"]);
  });

  it("names probes and retries by what they do", () => {
    const retry = { ...transfer, description: "Retry with the same key" };
    expect(namesOf(runOf({ scenario: "FAILED_TRANSACTION", requests: [transfer, retry] }))).toEqual([
      "Request A",
      "Retry with the same key",
    ]);
  });

  it("keeps names unique when several requests do the same", () => {
    const altered = { ...transfer, description: "Altered retry" };
    const requests = [transfer, altered, altered, altered, altered];
    expect(namesOf(runOf({ scenario: "DUPLICATE_REQUESTS", requests }))).toEqual([
      "Request 1",
      "Altered retry 2",
      "Altered retry 3",
      "Altered retry 4",
      "Altered retry 5",
    ]);
  });
});

describe("outcomeGroups", () => {
  it("lists only what occurred, completed requests first", () => {
    const groups = outcomeGroups(fiftyTransfers());
    expect(groups.map(({ outcome, label, requests }) => [outcome, label, requests.length])).toEqual([
      ["COMPLETED", "Completed", 10],
      ["DECLINED", "Declined", 40],
    ]);
  });

  it("puts errors and unknown outcomes last", () => {
    const requests: RequestSpec[] = [
      { ...transfer, outcome: "SETTLED_LATER" as Outcome },
      { ...transfer, outcome: "ERROR" },
      { ...transfer, outcome: "REPLAYED" },
      transfer,
    ];
    const groups = outcomeGroups(runOf({ scenario: "DUPLICATE_REQUESTS", requests }));
    expect(groups.map((group) => group.label)).toEqual(["Completed", "Replayed", "Error", "Unknown"]);
  });
});

describe("observedOrder", () => {
  it("follows the decisions of the ledger, not the arrival of the answers", () => {
    const run = runOf({
      scenario: "CONCURRENT_TRANSFERS",
      requests: [
        { outcome: "DECLINED", amount: 80_000, startedMs: 0.3, durationMs: 24, decidedMs: 21.4 },
        { outcome: "COMPLETED", amount: 80_000, startedMs: 0.4, durationMs: 39, decidedMs: 12.1 },
      ],
    });
    expect(observedOrder(run).map((request) => request.sequence)).toEqual([2, 1]);
  });

  it("uses the arrival of requests that the ledger never decided", () => {
    const run = runOf({
      scenario: "DUPLICATE_REQUESTS",
      requests: [
        { outcome: "REPLAYED", amount: 25_000, startedMs: 0.1, durationMs: 30 },
        { outcome: "REPLAYED", amount: 25_000, startedMs: 0.2, durationMs: 26 },
        { outcome: "COMPLETED", amount: 25_000, startedMs: 0.3, durationMs: 40, decidedMs: 9 },
      ],
    });
    expect(observedOrder(run).map((request) => request.sequence)).toEqual([3, 2, 1]);
  });

  it("orders decisions of the same instant by their ledger entries", () => {
    const run = runOf({
      scenario: "CONCURRENT_TRANSFERS",
      source: 60_000,
      requests: [
        { outcome: "DECLINED", amount: 30_000, startedMs: 0, durationMs: 9, decidedMs: 5 },
        { outcome: "COMPLETED", amount: 30_000, startedMs: 0, durationMs: 9, decidedMs: 5 },
        { outcome: "COMPLETED", amount: 30_000, startedMs: 0, durationMs: 9, decidedMs: 5 },
      ],
    });
    const [, second, third] = run.requests;
    if (second && third) {
      [second.entries, third.entries] = [third.entries, second.entries];
    }
    expect(observedOrder(run).map((request) => request.sequence)).toEqual([3, 2, 1]);
  });

  it("leaves the run itself in the order of its plan", () => {
    const run = fiftyTransfers();
    observedOrder(run);
    expect(run.requests.map((request) => request.sequence)).toEqual(
      Array.from({ length: 50 }, (_, index) => index + 1),
    );
  });
});
