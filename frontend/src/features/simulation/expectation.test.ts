import { describe, expect, it } from "vitest";
import { expectationOf } from "@/features/simulation/expectation";
import { countsOf, previewOf } from "@/features/simulation/test-support";
import type { ExpectedOutcome, OutcomeCounts } from "@/lib/api/types";

function expecting(counts: Partial<OutcomeCounts>, others: Partial<ExpectedOutcome> = {}) {
  const expected = {
    determinable: true,
    basis: "Based on the starting balance.",
    counts: countsOf(counts),
    finalBalances: null,
    ...others,
  };
  return expectationOf(previewOf({ scenario: "CONCURRENT_TRANSFERS", lanes: [], expected }));
}

describe("expectationOf", () => {
  it("predicts 50 transfers of Rp10.000 against Rp100.000", () => {
    const { segments, legend, label, basis, finalBalances } = expecting(
      { completed: 10, declined: 40 },
      { finalBalances: { source: 0, destination: 100_000 } },
    );

    expect(legend).toEqual([
      { id: "completed", tone: "accent", label: "10 funded" },
      { id: "declined", tone: "neutral", label: "40 declined" },
    ]);
    expect(segments).toHaveLength(50);
    expect(segments.filter(({ tone }) => tone === "accent")).toHaveLength(10);
    expect(segments.slice(9, 11).map((segment) => segment.label)).toEqual(["funded", "declined"]);
    expect(new Set(segments.map((segment) => segment.id)).size).toBe(50);
    expect(label).toBe("Expected: 10 funded, 40 declined");
    expect(basis).toBe("Based on the starting balance.");
    expect(finalBalances).toBe("Wallet A ends with Rp0 and Wallet B with Rp100.000.");
  });

  it("gives the reason instead of a guess when the outcome depends on the order", () => {
    const basis = "Depends on the order in which the transfers run.";
    expect(expecting({}, { determinable: false, basis, counts: null })).toEqual({
      basis,
      segments: [],
      legend: [],
      label: "The outcome cannot be predicted",
    });
  });

  it("leaves out the bar for a handful of requests", () => {
    const { segments, legend } = expecting({ completed: 1, declined: 1 });
    expect(segments).toEqual([]);
    expect(legend.map((item) => item.label)).toEqual(["1 funded", "1 declined"]);
  });

  it.each<[Partial<OutcomeCounts>, [string, string][]]>([
    [
      { completed: 1, replayed: 4 },
      [
        ["accent", "1 completed"],
        ["neutral", "4 replayed"],
      ],
    ],
    [
      { completed: 1, rejected: 4 },
      [
        ["accent", "1 completed"],
        ["neutral", "4 rejected"],
      ],
    ],
    [
      { completed: 1, rolledBack: 1 },
      [
        ["accent", "1 completed"],
        ["neutral", "1 rolled back"],
      ],
    ],
    [
      { declined: 1, replayed: 4 },
      [
        ["neutral", "1 declined"],
        ["accent", "4 replayed"],
      ],
    ],
    [{ declined: 50 }, [["neutral", "50 declined"]]],
    [{ blocked: 5 }, [["neutral", "5 blocked"]]],
  ])("describes %o without two groups that look alike", (counts, legend) => {
    expect(expecting(counts).legend.map(({ tone, label }) => [tone, label])).toEqual(legend);
  });
});
