import { describe, expect, it } from "vitest";
import { declineNote, headlineOf } from "@/features/simulation/headline";
import { checkOf, countsOf, runOf, type RequestSpec } from "@/features/simulation/test-support";
import type { OutcomeCounts, ScenarioId, SimulationRun } from "@/lib/api/types";

const request: RequestSpec = {
  outcome: "COMPLETED",
  amount: 5_000,
  startedMs: 0,
  durationMs: 9,
  decidedMs: 5,
};

function runWith(
  scenario: ScenarioId,
  counts: Partial<OutcomeCounts>,
  changes: Partial<SimulationRun> & { errors?: number } = {},
): SimulationRun {
  const run = runOf({ scenario, requests: [request] });
  const { errors = 0, ...others } = changes;
  const finalBalances = { source: 0, destination: 0 };
  return {
    ...run,
    actual: { counts: countsOf(counts), errors, peakConcurrency: 1, finalBalances },
    ...others,
  };
}

const drift = {
  walletName: "Wallet A",
  injected: 5_000,
  detected: true,
  reportedDifference: 5_000,
  revertedAfterwards: true,
};

describe("headlineOf", () => {
  it.each<[ScenarioId, Partial<OutcomeCounts>, string]>([
    ["LEDGER_RECONCILIATION", { completed: 20 }, "Balances match the books"],
    ["LEDGER_RECONCILIATION", { declined: 20 }, "Balances match the books"],
    ["UNAUTHORIZED_ACCESS", { blocked: 5 }, "Unauthorized access blocked"],
    ["INSUFFICIENT_BALANCE", { declined: 1 }, "Overdraft prevented"],
    ["CONCURRENT_TRANSFERS", { declined: 50 }, "Overdraft prevented"],
    ["DUPLICATE_REQUESTS", { declined: 1, replayed: 4 }, "Overdraft prevented"],
    ["DUPLICATE_REQUESTS", { declined: 1, rejected: 4 }, "Overdraft prevented"],
    ["FAILED_TRANSACTION", { declined: 1 }, "Overdraft prevented"],
    ["FAILED_TRANSACTION", { rolledBack: 1, completed: 1 }, "Rolled back, then recovered"],
    ["FAILED_TRANSACTION", { rolledBack: 1 }, "Failed transfer rolled back"],
    ["DUPLICATE_REQUESTS", { completed: 1, replayed: 4 }, "Duplicate payments prevented"],
    ["DUPLICATE_REQUESTS", { completed: 1, rejected: 4 }, "Altered retries rejected"],
    ["DUPLICATE_REQUESTS", { completed: 4, declined: 1 }, "Each key counted as a new payment"],
    ["CONCURRENT_TRANSFERS", { completed: 1, declined: 1 }, "Double spending prevented"],
    ["CONCURRENT_TRANSFERS", { completed: 2 }, "All transfers completed"],
    ["NORMAL_TRANSFER", { completed: 1 }, "Transfer completed"],
  ])("says for %s with %o: %s", (scenario, counts, title) => {
    expect(headlineOf(runWith(scenario, counts))).toMatchObject({ tone: "success", title });
  });

  it("puts unexpected errors before everything else", () => {
    const run = runWith(
      "CONCURRENT_TRANSFERS",
      { completed: 1, declined: 1 },
      { status: "FAILED", errors: 1 },
    );
    expect(headlineOf(run)).toMatchObject({ tone: "danger", title: "Unexpected errors occurred" });
  });

  it("does not sell a failed run as a success, whatever its counts say", () => {
    const run = runWith("CONCURRENT_TRANSFERS", { completed: 2 }, { status: "FAILED" });
    expect(headlineOf(run)).toMatchObject({ tone: "danger", title: "Results did not match the prediction" });
  });

  it("tells who tampered with a balance", () => {
    expect(headlineOf(runWith("LEDGER_RECONCILIATION", { completed: 20 }, { drift }))).toMatchObject({
      tone: "success",
      title: "Tampered balance detected",
      note: "Rp5.000 was added to Wallet A's stored balance in a transaction that was rolled back. Reconciliation reported a difference of Rp5.000.",
    });
  });

  it("does not claim a rollback or a detection that did not happen", () => {
    const missed = { ...drift, detected: false, reportedDifference: 0, revertedAfterwards: false };
    const run = runWith("LEDGER_RECONCILIATION", { completed: 20 }, { status: "FAILED", drift: missed });
    expect(headlineOf(run)).toMatchObject({
      tone: "danger",
      title: "Results did not match the prediction",
      note: "Rp5.000 was added to Wallet A's stored balance and is still there. Reconciliation reported no difference.",
    });
  });

  it("needs no note without tampering", () => {
    expect(headlineOf(runWith("LEDGER_RECONCILIATION", { completed: 20 })).note).toBeUndefined();
  });

  it.each<[string, SimulationRun]>([
    ["errors", runWith("NORMAL_TRANSFER", { completed: 1 }, { errors: 1 })],
    [
      "a failed check",
      runWith("NORMAL_TRANSFER", { completed: 1 }, { checks: [checkOf("COMPLETED", 1, 0)] }),
    ],
    [
      "an undetected drift",
      runWith("LEDGER_RECONCILIATION", { completed: 20 }, { drift: { ...drift, detected: false } }),
    ],
    ["no outcome", runWith("NORMAL_TRANSFER", {})],
    ["replays of nothing", runWith("DUPLICATE_REQUESTS", { replayed: 5 })],
    ["attempts that were not blocked", runWith("UNAUTHORIZED_ACCESS", { completed: 5 })],
    ["no result", runWith("NORMAL_TRANSFER", {}, { actual: null })],
    [
      "a status it does not know",
      runWith("NORMAL_TRANSFER", { completed: 1 }, { status: "PAUSED" as "PASSED" }),
    ],
  ])("does not present contradictory data as a success: %s", (_, run) => {
    expect(headlineOf(run).tone).toBe("danger");
  });

  it("draws no conclusion from a run without results", () => {
    expect(
      headlineOf(runOf({ scenario: "NORMAL_TRANSFER", status: "RUNNING", requests: [request] })),
    ).toMatchObject({
      tone: "accent",
      title: "Simulation running",
    });
    const interrupted = runOf({ scenario: "NORMAL_TRANSFER", status: "INTERRUPTED", requests: [request] });
    expect(headlineOf(interrupted)).toMatchObject({
      tone: "neutral",
      note: "This run was interrupted before it finished.",
    });
  });
});

describe("declineNote", () => {
  const declined: RequestSpec = { ...request, outcome: "DECLINED" };

  it("tells why transfers were declined", () => {
    const run = runOf({ scenario: "CONCURRENT_TRANSFERS", requests: [request, declined, declined] });
    expect(declineNote(run)).toBe("The balance covered only 1 of 3.");
  });

  it("does not explain a result that contradicts the prediction", () => {
    const run = runOf({ scenario: "CONCURRENT_TRANSFERS", status: "FAILED", requests: [declined, declined] });
    expect(declineNote(run)).toBeUndefined();
  });

  it("has nothing to say when every transfer went through", () => {
    expect(declineNote(runOf({ scenario: "CONCURRENT_TRANSFERS", requests: [request] }))).toBeUndefined();
  });
});
