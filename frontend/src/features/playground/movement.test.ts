import { describe, expect, it } from "vitest";
import { movementOf } from "@/features/playground/movement";
import { runOf } from "@/features/simulation/test-support";
import type { Outcome, SimulatedRequest } from "@/lib/api/types";

function requestWith(outcome: Outcome, own: Partial<SimulatedRequest> = {}): SimulatedRequest {
  const run = runOf({
    scenario: "NORMAL_TRANSFER",
    requests: [{ outcome, amount: 80_000, startedMs: 0, durationMs: 20, decidedMs: 10 }],
  });
  const [request] = run.requests;
  if (!request) {
    throw new Error("The run has no request.");
  }
  return { ...request, ...own };
}

describe("movementOf", () => {
  it("shows both sides of a transfer", () => {
    const { statement, isAlarming, entries } = movementOf(requestWith("COMPLETED"));
    expect(statement).toBe("Debits equal credits.");
    expect(isAlarming).toBe(false);
    expect(entries).toHaveLength(2);
  });

  it("notices when both sides differ", () => {
    const [debit] = requestWith("COMPLETED").entries;
    const { statement, isAlarming } = movementOf(requestWith("COMPLETED", { entries: debit ? [debit] : [] }));
    expect(statement).toBe("Debits and credits do not match.");
    expect(isAlarming).toBe(true);
  });

  it("believes the ledger and not the answer", () => {
    const { statement } = movementOf(requestWith("COMPLETED", { entries: [], transferred: 0 }));
    expect(statement).toBe("No funds moved for this request.");
  });

  it("does not guess what became of a request without an answer", () => {
    const { statement, isAlarming } = movementOf(requestWith("ERROR"));
    expect(statement).toBe("The outcome of this request is unknown.");
    expect(isAlarming).toBe(true);
  });
});
