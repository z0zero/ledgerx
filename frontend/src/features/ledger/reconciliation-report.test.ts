import { describe, expect, it } from "vitest";
import { alarmTitle, checkSummary, failedChecks } from "@/features/ledger/reconciliation-report";
import { walletA, walletB } from "@/features/ledger/transaction-fixtures";
import type { ReconciliationReport } from "@/lib/api/types";

const sound: ReconciliationReport = {
  balanced: true,
  checkedAt: new Date(2026, 11, 23, 9, 2, 41).toISOString(),
  durationMs: 5,
  accountsChecked: 3,
  transactionsChecked: 1,
  entriesChecked: 2,
  totalDebits: 100_000,
  totalCredits: 100_000,
  walletBalances: 100_000,
  fundingBalance: 100_000,
  checks: [
    { code: "TRANSACTIONS_BALANCED", passed: true },
    { code: "BALANCES_MATCH_ENTRIES", passed: true },
    { code: "BOOKS_CLOSED", passed: true },
    { code: "NO_NEGATIVE_BALANCES", passed: true },
  ],
  discrepancies: [],
};

function withDrift(...accounts: (typeof walletA)[]): ReconciliationReport {
  return {
    ...sound,
    balanced: false,
    checks: sound.checks.map((check) => ({ ...check, passed: check.code === "TRANSACTIONS_BALANCED" })),
    discrepancies: accounts.map((account) => ({
      account,
      storedBalance: 105_000,
      derivedBalance: 100_000,
      difference: 5_000,
    })),
  };
}

describe("summary of a check", () => {
  it.each([
    [2, 5, "2 entries checked at 09:02:41 in 5 ms"],
    [1, 0, "1 entry checked at 09:02:41 in less than 1 ms"],
    [250, 1_340, "250 entries checked at 09:02:41 in 1.3 s"],
  ])("reads well for %d entries in %d ms", (entriesChecked, durationMs, text) => {
    expect(checkSummary({ ...sound, entriesChecked, durationMs })).toBe(text);
  });
});

describe("alarm", () => {
  it("names the account when it is only one", () => {
    expect(alarmTitle(withDrift(walletA))).toBe("The balance of Wallet A does not match its entries");
    expect(alarmTitle(withDrift(walletA, walletB))).toBe("2 balances do not match their entries");
    expect(alarmTitle(withDrift())).toBe("The books do not match");
  });

  it("explains the failed checks that do not lead to a single account", () => {
    expect(failedChecks(sound)).toEqual([]);
    expect(failedChecks(withDrift(walletA))).toEqual([
      "The wallets together do not hold the amount that was put into them.",
      "At least one account is or was below zero.",
    ]);
  });
});
