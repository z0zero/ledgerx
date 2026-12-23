package io.github.z0zero.ledgerx.ledger;

import java.time.Instant;
import java.util.List;

/**
 * The books of one workspace, recomputed from the ledger entries.
 *
 * @param walletBalances sum of all stored wallet balances
 * @param fundingBalance stored balance of the funding source, which must equal the sum of all wallets
 */
public record ReconciliationReport(
        boolean balanced,
        Instant checkedAt,
        long durationMs,
        long accountsChecked,
        long transactionsChecked,
        long entriesChecked,
        long totalDebits,
        long totalCredits,
        long walletBalances,
        long fundingBalance,
        List<Check> checks,
        List<Discrepancy> discrepancies) {

    public enum CheckCode {
        /** Every posted transaction has one debit and one credit of its amount, declined ones have no entries. */
        TRANSACTIONS_BALANCED,
        /** Every stored balance equals the sum of the account's entries. */
        BALANCES_MATCH_ENTRIES,
        /** Total debits equal total credits, and all wallets together equal the funds that entered the system. */
        BOOKS_CLOSED,
        /** No account is or ever was below zero. */
        NO_NEGATIVE_BALANCES
    }

    public record Check(CheckCode code, boolean passed) {}

    /** An account whose stored balance differs from the balance derived from its entries. */
    public record Discrepancy(AccountRef account, long storedBalance, long derivedBalance, long difference) {}
}
