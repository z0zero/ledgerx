import { Check, CircleQuestionMark, Minus, RotateCw, Undo2, X, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/status";
import type { Outcome, SimulatedRequest, SimulationRun } from "@/lib/api/types";
import { formatCount, pluralize } from "@/lib/format";

interface OutcomePresentation {
  tone: Tone;
  icon: LucideIcon;
  label: string;
}

/** In the order in which groups of requests are listed. Indexed by string, because a newer server may know more outcomes. */
const presentations: Record<string, OutcomePresentation> = {
  COMPLETED: { tone: "success", icon: Check, label: "Completed" },
  DECLINED: { tone: "warning", icon: Minus, label: "Declined" },
  REPLAYED: { tone: "accent", icon: RotateCw, label: "Replayed" },
  REJECTED: { tone: "warning", icon: Minus, label: "Rejected" },
  BLOCKED: { tone: "warning", icon: Minus, label: "Blocked" },
  ROLLED_BACK: { tone: "danger", icon: Undo2, label: "Rolled back" },
  ERROR: { tone: "danger", icon: X, label: "Error" },
} satisfies Record<Outcome, OutcomePresentation>;

const unknownOutcome: OutcomePresentation = { tone: "danger", icon: CircleQuestionMark, label: "Unknown" };

export function presentOutcome(outcome: Outcome) {
  return presentations[outcome] ?? unknownOutcome;
}

/** `40 declined`, `1 error`. */
export function outcomeCount(outcome: Outcome, count: number) {
  return outcome === "ERROR"
    ? pluralize(count, "error")
    : `${formatCount(count)} ${presentOutcome(outcome).label.toLowerCase()}`;
}

/** Runs that are still going on or were interrupted have neither requests nor results. */
export function isFinished(run: SimulationRun) {
  return run.status === "PASSED" || run.status === "FAILED";
}

const LETTERS = "ABCD";

/**
 * `Request A` in small runs and `Request 7` in larger ones. Requests that are not plain transfers are named by what they do,
 * for example `Read wallet` or `Retry with the same key`.
 */
export function requestName(request: SimulatedRequest, run: SimulationRun) {
  const letter = run.requests.length <= LETTERS.length ? LETTERS[request.sequence - 1] : undefined;
  const id = letter ?? String(request.sequence);
  if (request.description === "Transfer") {
    return `Request ${id}`;
  }
  const isUnique = run.requests.every(
    (other) => other === request || other.description !== request.description,
  );
  return isUnique ? request.description : `${request.description} ${id}`;
}

interface OutcomeGroup {
  outcome: Outcome;
  /** `Completed`, to be followed by the number of requests. */
  label: string;
  requests: SimulatedRequest[];
}

/** The requests of a run by outcome, for example for a filter. Outcomes that did not occur are left out. */
export function outcomeGroups(run: SimulationRun): OutcomeGroup[] {
  const order = Object.keys(presentations);
  const rank = (outcome: Outcome) => (order.includes(outcome) ? order.indexOf(outcome) : order.length);
  const outcomes = [...new Set(run.requests.map((request) => request.outcome))];
  return outcomes
    .sort((a, b) => rank(a) - rank(b))
    .map((outcome) => ({
      outcome,
      label: presentOutcome(outcome).label,
      requests: run.requests.filter((request) => request.outcome === outcome),
    }));
}

/** When the ledger decided about a request. Requests that never reached a decision count from the moment of their answer. */
export function observedAtMs(request: SimulatedRequest) {
  return request.decidedOffsetMs ?? request.startedOffsetMs + request.durationMs;
}

/**
 * The requests of a run in the order in which they were settled. Answers arrive in a different order than the ledger decides, and
 * only the latter explains the balances. At the same instant the entry ids tell the order, because the ledger assigns them
 * while it holds the locks.
 */
export function observedOrder(run: SimulationRun) {
  const firstEntry = (request: SimulatedRequest) => request.entries[0]?.id ?? Number.MAX_SAFE_INTEGER;
  return [...run.requests].sort(
    (a, b) => observedAtMs(a) - observedAtMs(b) || firstEntry(a) - firstEntry(b) || a.sequence - b.sequence,
  );
}
