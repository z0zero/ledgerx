import { describe, expect, it } from "vitest";
import {
  declinedTransferOf,
  funding,
  transferOf,
  walletA,
  walletB,
} from "@/features/ledger/transaction-fixtures";
import { accountName, journalLines, momentOf } from "@/features/ledger/transactions";

describe("lines of the journal", () => {
  it("has a line for the debit and one for the credit", () => {
    expect(journalLines(transferOf())).toEqual([
      { account: walletA, debit: 80_000 },
      { account: walletB, credit: 80_000 },
    ]);
  });

  it("only names the accounts of a declined transfer, because nothing was written down", () => {
    expect(journalLines(declinedTransferOf())).toEqual([{ account: walletA }, { account: walletB }]);
  });
});

describe("the moment of a transaction", () => {
  const now = new Date(2026, 11, 24, 15, 0);

  it.each([
    [new Date(2026, 11, 24, 9, 2), { time: "09:02", day: undefined }],
    [new Date(2026, 11, 23, 9, 2), { time: "09:02", day: "23 Dec" }],
    [new Date(2025, 11, 23, 9, 2), { time: "09:02", day: "23 Dec 2025" }],
  ])("names the day unless it is today: %s", (date, moment) => {
    expect(momentOf(date.toISOString(), now)).toEqual(moment);
  });
});

describe("the name of an account", () => {
  const simulated = transferOf({ debitAccount: funding, origin: "Run 3 · Concurrent transfers" });

  it("includes the run, because every run has wallets with the same names", () => {
    expect(accountName(simulated, walletB.id)).toBe("Wallet B · Run 3 · Concurrent transfers");
    expect(accountName(transferOf(), walletB.id)).toBe("Wallet B");
  });

  it("leaves out the run for the account that funds all of them", () => {
    expect(accountName(simulated, funding.id)).toBe("Virtual funding");
  });
});
