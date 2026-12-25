import type { ReconciliationReport } from "@/lib/api/types";
import { formatClock, formatDuration, pluralize } from "@/lib/format";

/** `6 entries checked at 09:02:41 in 5 ms`. */
export function checkSummary({ entriesChecked, checkedAt, durationMs }: ReconciliationReport) {
  return `${pluralize(entriesChecked, "entry", "entries")} checked at ${formatClock(checkedAt)} in ${timeTaken(durationMs)}`;
}

/** The backend counts whole milliseconds, and a small ledger does not even take one. */
function timeTaken(milliseconds: number) {
  if (milliseconds === 0) {
    return "less than 1 ms";
  }
  return milliseconds < 10 ? `${milliseconds} ms` : formatDuration(milliseconds);
}

/** What is wrong with the books in one line. */
export function alarmTitle({ discrepancies }: ReconciliationReport) {
  const [first] = discrepancies;
  if (!first) {
    return "The books do not match";
  }
  return discrepancies.length === 1
    ? `The balance of ${first.account.name} does not match its entries`
    : `${pluralize(discrepancies.length, "balance")} do not match their entries`;
}

type CheckCode = ReconciliationReport["checks"][number]["code"];

/** Balances that differ are listed one by one. The other checks do not know which account is to blame. */
const explanations: Partial<Record<CheckCode, string>> = {
  TRANSACTIONS_BALANCED: "The two sides of at least one transaction are not equal.",
  BOOKS_CLOSED: "The wallets together do not hold the amount that was put into them.",
  NO_NEGATIVE_BALANCES: "At least one account is or was below zero.",
};

export function failedChecks({ checks }: ReconciliationReport) {
  return checks.filter((check) => !check.passed).flatMap(({ code }) => explanations[code] ?? []);
}
