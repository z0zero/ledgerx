import { describe, expect, it } from "vitest";
import { checkSummary, keyChecks, presentCheck } from "@/features/simulation/checks";
import { checkOf, runOf } from "@/features/simulation/test-support";
import type { Check } from "@/lib/api/types";

function runWith(checks: Check[]) {
  const request = { outcome: "COMPLETED", amount: 5_000, startedMs: 0, durationMs: 9, decidedMs: 5 } as const;
  return { ...runOf({ scenario: "NORMAL_TRANSFER", requests: [request] }), checks };
}

const unpredicted: Check = { ...checkOf("COMPLETED", null, 13), passed: null };

describe("presentCheck", () => {
  it("formats every kind of value", () => {
    expect(presentCheck({ ...checkOf("DECLINED", 40, 40), label: "Declined requests" })).toMatchObject({
      label: "Declined requests",
      expected: "40",
      actual: "40",
      verdict: { tone: "success", label: "Passed" },
    });
    expect(presentCheck({ ...checkOf("SOURCE_BALANCE", 0, 20_000), unit: "RUPIAH" })).toMatchObject({
      expected: "Rp0",
      actual: "Rp20.000",
      verdict: { tone: "danger", label: "Failed" },
    });
    expect(
      presentCheck({ ...checkOf("CONCURRENCY", "At least 2", 17), passed: true, unit: "STATE" }),
    ).toMatchObject({ expected: "At least 2", actual: "17", verdict: { label: "Passed" } });
  });

  it("does not judge what nobody predicted", () => {
    expect(presentCheck(unpredicted)).toMatchObject({ expected: "Not predicted", actual: "13" });
    expect(presentCheck(unpredicted).verdict).toBeUndefined();
  });
});

describe("checkSummary", () => {
  it("counts only checks with a prediction", () => {
    const checks = [checkOf("DECLINED", 4, 4), checkOf("UNEXPECTED_ERRORS", 0, 1), unpredicted];
    expect(checkSummary(runWith(checks))).toBe("1 of 2 checks passed");
    expect(checkSummary(runWith([checkOf("COMPLETED", 1, 1)]))).toBe("1 of 1 check passed");
  });

  it("says nothing when nothing was compared", () => {
    expect(checkSummary(runWith([]))).toBeUndefined();
    expect(checkSummary(runWith([unpredicted]))).toBeUndefined();
  });
});

describe("keyChecks", () => {
  it("states whether money and books are intact", () => {
    const checks = [
      checkOf("COMPLETED", 1, 1),
      checkOf("FUNDS_CONSERVED", 100_000, 100_000),
      checkOf("LEDGER_BALANCED", "Balanced", "Out of balance"),
    ];
    expect(keyChecks(runWith(checks)).map(({ tone, label }) => [tone, label])).toEqual([
      ["success", "Total funds unchanged"],
      ["danger", "Ledger out of balance"],
    ]);
  });

  it("claims nothing that was not checked", () => {
    expect(keyChecks(runWith([]))).toEqual([]);
  });
});
