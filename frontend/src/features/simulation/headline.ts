import { Check, Ellipsis, Minus, X, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/tones";
import { isFinished } from "@/features/simulation/outcomes";
import type { OutcomeCounts, SimulationRun } from "@/lib/api/types";
import { formatCount, formatRupiah } from "@/lib/format";

interface Headline {
  tone: Tone;
  icon: LucideIcon;
  title: string;
  note?: string;
}

/** Says nothing about the outcome, because nobody knows it yet. */
export const runningHeadline: Headline = { tone: "accent", icon: Ellipsis, title: "Simulation running" };

/** What a run has shown, in a few words. Decided by what was observed, never by what was configured. */
export function headlineOf(run: SimulationRun): Headline {
  if (run.status === "RUNNING") {
    return runningHeadline;
  }
  if (run.status === "INTERRUPTED") {
    const note = "This run was interrupted before it finished.";
    return { tone: "neutral", icon: Minus, title: "Run interrupted", note };
  }
  const { actual } = run;
  if (!isFinished(run) || !actual) {
    return { tone: "danger", icon: X, title: "No result recorded" };
  }
  const note = driftNote(run.drift);
  if (actual.errors > 0) {
    return { tone: "danger", icon: X, title: "Unexpected errors occurred", note };
  }
  const isRefuted = run.status === "FAILED" || run.checks.some((check) => check.passed === false);
  const title = isRefuted ? undefined : successTitle(run, actual.counts);
  return title === undefined
    ? { tone: "danger", icon: X, title: "Results did not match the prediction", note }
    : { tone: "success", icon: Check, title, note };
}

/** The first match wins. Undefined when the counts do not support any of the claims. */
function successTitle({ scenario, drift }: SimulationRun, counts: OutcomeCounts) {
  const { completed, replayed, declined, rejected, blocked, rolledBack } = counts;
  if (scenario === "LEDGER_RECONCILIATION") {
    if (!drift?.injected) {
      return "Balances match the books";
    }
    return drift.detected ? "Tampered balance detected" : undefined;
  }
  if (scenario === "UNAUTHORIZED_ACCESS") {
    return blocked > 0 ? "Unauthorized access blocked" : undefined;
  }
  if (completed === 0 && rolledBack === 0 && declined > 0) {
    return "Overdraft prevented";
  }
  if (scenario === "FAILED_TRANSACTION" && rolledBack > 0) {
    return completed > 0 ? "Rolled back, then recovered" : "Failed transfer rolled back";
  }
  if (completed === 0) {
    return undefined;
  }
  if (scenario === "DUPLICATE_REQUESTS") {
    if (replayed > 0) {
      return "Duplicate payments prevented";
    }
    return rejected > 0 ? "Altered retries rejected" : "Each key counted as a new payment";
  }
  if (scenario === "CONCURRENT_TRANSFERS") {
    return declined > 0 ? "Double spending prevented" : "All transfers completed";
  }
  return "Transfer completed";
}

/** Tells who tampered with the balance, because the ledger itself never does. */
function driftNote(drift: SimulationRun["drift"]) {
  if (!drift?.injected) {
    return undefined;
  }
  const change = `${formatRupiah(drift.injected)} was added to ${drift.walletName}'s stored balance`;
  const cleanup = drift.revertedAfterwards ? "in a transaction that was rolled back" : "and is still there";
  const report =
    drift.reportedDifference === 0
      ? "no difference"
      : `a difference of ${formatRupiah(drift.reportedDifference)}`;
  return `${change} ${cleanup}. Reconciliation reported ${report}.`;
}

/**
 * `The balance covered only 1 of 2.` For a card that is not followed by a list of the requests and their reasons. It draws no
 * conclusion from a result that contradicts the prediction.
 */
export function declineNote(run: SimulationRun) {
  const { completed = 0, declined = 0 } = run.actual?.counts ?? {};
  if (declined === 0 || headlineOf(run).tone !== "success") {
    return undefined;
  }
  return `The balance covered only ${formatCount(completed)} of ${formatCount(completed + declined)}.`;
}
