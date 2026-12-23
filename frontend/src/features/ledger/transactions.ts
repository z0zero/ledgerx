import type { AccountRef, LedgerEntry, Rupiah, Transaction, TransactionType, Uuid } from "@/lib/api/types";
import { formatTime } from "@/lib/format";

/** The words that the activity list of the backend uses as well. */
const names: Record<TransactionType, string> = { TRANSFER: "Transfer", TOP_UP: "Sandbox funding" };

export function transactionName(type: TransactionType) {
  return names[type];
}

/** The time, and the day unless it is today, for a column with one line for each. */
export function momentOf(instant: string, now?: Date) {
  const [time = "", day] = formatTime(instant, now).split(", ").reverse();
  return { time, day };
}

export interface JournalLine {
  account: AccountRef;
  debit?: Rupiah;
  credit?: Rupiah;
}

/** One line per entry, the debit first. A declined transfer has no entries and only names its accounts. */
export function journalLines({ entries, debitAccount, creditAccount }: Transaction): JournalLine[] {
  if (entries.length === 0) {
    return [{ account: debitAccount }, { account: creditAccount }];
  }
  return entries.map(({ account, direction, amount }) =>
    direction === "DEBIT" ? { account, debit: amount } : { account, credit: amount },
  );
}

/** What each side of a transaction adds up to. In a sound ledger both are the same. */
export function sidesOf(entries: LedgerEntry[]) {
  const totalOf = (direction: LedgerEntry["direction"]) =>
    entries.filter((entry) => entry.direction === direction).reduce((sum, entry) => sum + entry.amount, 0);
  return { debits: totalOf("DEBIT"), credits: totalOf("CREDIT") };
}

/**
 * The name of an account that takes part in a transaction. Every simulation run has wallets of its own with the same names, so
 * theirs include the run.
 */
export function accountName({ debitAccount, creditAccount, origin }: Transaction, id: Uuid) {
  const account = [debitAccount, creditAccount].find((candidate) => candidate.id === id);
  return account?.kind === "WALLET" && origin ? `${account.name} · ${origin}` : account?.name;
}
