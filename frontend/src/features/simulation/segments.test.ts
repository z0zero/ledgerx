import { describe, expect, it } from "vitest";
import { observedSegments } from "@/features/simulation/segments";
import { fiftyTransfers, runOf, type RequestSpec } from "@/features/simulation/test-support";

describe("observedSegments", () => {
  it("shows the requests in the order in which the ledger settled them", () => {
    const { segments, legend, label } = observedSegments(fiftyTransfers());

    expect(segments.map(({ tone }) => tone)).toEqual([
      ...Array.from({ length: 10 }, () => "success"),
      ...Array.from({ length: 40 }, () => "warning"),
    ]);
    // In the plan of this run, request 4 was the second to get hold of the wallet.
    expect(segments[1]).toEqual({ id: "4", tone: "success", label: "Request 4: Completed" });
    expect(legend.map((item) => item.label)).toEqual(["10 completed", "40 declined"]);
    expect(label).toBe("Requests in the order in which they were settled: 10 completed, 40 declined");
  });

  it("mixes outcomes the way they happened", () => {
    const at = (outcome: RequestSpec["outcome"], ms: number): RequestSpec => ({
      outcome,
      amount: 5_000,
      startedMs: 0,
      durationMs: ms + 4,
      decidedMs: outcome === "ERROR" ? undefined : ms,
    });
    const run = runOf({
      scenario: "CONCURRENT_TRANSFERS",
      status: "FAILED",
      requests: [
        at("DECLINED", 30),
        at("COMPLETED", 10),
        at("ERROR", 14),
        at("COMPLETED", 22),
        at("DECLINED", 25),
      ],
    });
    expect(observedSegments(run).segments.map(({ id, tone }) => [id, tone])).toEqual([
      ["2", "success"],
      ["3", "danger"],
      ["4", "success"],
      ["5", "warning"],
      ["1", "warning"],
    ]);
  });
});
