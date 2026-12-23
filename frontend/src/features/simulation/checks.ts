import { Check as CheckMark, X, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/status";
import type { Check, CheckCode, SimulationRun } from "@/lib/api/types";
import { formatCount, formatRupiah } from "@/lib/format";

interface Verdict {
  tone: Tone;
  icon: LucideIcon;
  label: string;
}

function verdictOf(passed: boolean): Verdict {
  return passed
    ? { tone: "success", icon: CheckMark, label: "Passed" }
    : { tone: "danger", icon: X, label: "Failed" };
}

interface CheckPresentation {
  label: string;
  expected: string;
  actual: string;
  /** Undefined when nothing was predicted, so there is nothing to judge. */
  verdict?: Verdict;
}

/** The texts of a check for the comparison of expected and actual results. */
export function presentCheck({ label, unit, expected, actual, passed }: Check): CheckPresentation {
  const text = (value: number | string) => {
    if (typeof value === "string") {
      return value;
    }
    return unit === "RUPIAH" ? formatRupiah(value) : formatCount(value);
  };
  return {
    label,
    expected: expected === null ? "Not predicted" : text(expected),
    actual: text(actual),
    verdict: passed === null ? undefined : verdictOf(passed),
  };
}

/** `9 of 9 checks passed`. Undefined when nothing was compared. */
export function checkSummary(run: SimulationRun) {
  const judged = run.checks.filter((check) => check.passed !== null);
  const passed = judged.filter((check) => check.passed);
  if (judged.length === 0) {
    return undefined;
  }
  return `${passed.length} of ${judged.length} ${judged.length === 1 ? "check" : "checks"} passed`;
}

const statements = new Map<CheckCode, { passed: string; failed: string }>([
  ["FUNDS_CONSERVED", { passed: "Total funds unchanged", failed: "Total funds changed" }],
  ["LEDGER_BALANCED", { passed: "Ledger balanced", failed: "Ledger out of balance" }],
]);

/** The two checks that matter for every run, as short statements for the result card. */
export function keyChecks(run: SimulationRun): Verdict[] {
  return run.checks.flatMap(({ code, passed }) => {
    const statement = statements.get(code);
    return statement && passed !== null
      ? [{ ...verdictOf(passed), label: passed ? statement.passed : statement.failed }]
      : [];
  });
}
