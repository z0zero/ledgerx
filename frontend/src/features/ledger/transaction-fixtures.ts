import type { AccountRef, LedgerEntry, Transaction } from "@/lib/api/types";

export const walletA: AccountRef = {
  id: "01a2a208-0000-7000-8000-00000000000a",
  name: "Wallet A",
  kind: "WALLET",
};
export const walletB: AccountRef = {
  id: "01a2a208-0000-7000-8000-00000000000b",
  name: "Wallet B",
  kind: "WALLET",
};
export const funding: AccountRef = {
  id: "01a2a208-0000-7000-8000-00000000000f",
  name: "Virtual funding",
  kind: "FUNDING_SOURCE",
};

const debit: LedgerEntry = {
  id: 1,
  account: walletA,
  direction: "DEBIT",
  amount: 80_000,
  balanceBefore: 100_000,
  balanceAfter: 20_000,
};
const credit: LedgerEntry = {
  id: 2,
  account: walletB,
  direction: "CREDIT",
  amount: 80_000,
  balanceBefore: 0,
  balanceAfter: 80_000,
};

/** Wallet A has sent Rp80.000 to wallet B. */
export function transferOf(changes: Partial<Transaction> = {}): Transaction {
  return {
    id: "01a2a208-0000-7000-8000-000000000001",
    type: "TRANSFER",
    status: "POSTED",
    declineReason: null,
    amount: 80_000,
    currency: "IDR",
    debitAccount: walletA,
    creditAccount: walletB,
    availableBalance: null,
    note: null,
    requestId: "req_test00000001",
    origin: null,
    correlationId: null,
    createdAt: "2026-12-23T09:02:41Z",
    entries: [debit, credit],
    ...changes,
  };
}

/** Wallet A only had Rp20.000. */
export function declinedTransferOf(changes: Partial<Transaction> = {}) {
  return transferOf({
    status: "DECLINED",
    declineReason: "INSUFFICIENT_FUNDS",
    availableBalance: 20_000,
    entries: [],
    ...changes,
  });
}
