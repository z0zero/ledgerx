import type { LedgerEntry, SimulatedRequest } from "@/lib/api/types";

interface Movement {
  statement: string;
  /** Whether something is wrong with what the ledger says, or whether it is not known what it says. */
  isAlarming: boolean;
  entries: LedgerEntry[];
}

/** What a request did to the balances. Only the ledger decides that, not the answer that the request got. */
export function movementOf({ entries, transferred }: SimulatedRequest): Movement {
  if (entries.length > 0) {
    const isBalanced = sumOf(entries, "DEBIT") === sumOf(entries, "CREDIT");
    const statement = isBalanced ? "Debits equal credits." : "Debits and credits do not match.";
    return { statement, isAlarming: !isBalanced, entries };
  }
  return transferred === 0
    ? { statement: "No funds moved for this request.", isAlarming: false, entries }
    : { statement: "The outcome of this request is unknown.", isAlarming: true, entries };
}

function sumOf(entries: LedgerEntry[], direction: LedgerEntry["direction"]) {
  return entries
    .filter((entry) => entry.direction === direction)
    .reduce((sum, { amount }) => sum + amount, 0);
}
