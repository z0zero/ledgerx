package io.github.z0zero.ledgerx.ledger;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;

/** The books of one workspace, recomputed from the ledger entries. */
public record ReconciliationReport(
        boolean balanced,
        Instant checkedAt,
        long durationMs,
        long accountsChecked,
        long transactionsChecked,
        long entriesChecked,
        long totalDebits,
        long totalCredits,

        @Schema(description = "Sum of all stored wallet balances.")
        long walletBalances,

        @Schema(description = "Stored balance of the funding source, which must equal the sum of all wallets.")
        long fundingBalance,

        List<Check> checks,
        List<Discrepancy> discrepancies) {

    public enum CheckCode {
        /** Every posted transaction has a debit and a credit of its amount on its accounts, declined ones have no entries. */
        TRANSACTIONS_BALANCED,
        /** Stored balances, and the balance after each entry, equal the sum of the entries up to that point. */
        BALANCES_MATCH_ENTRIES,
        /** Total debits equal total credits, and all wallets together equal the funds that entered the system. */
        BOOKS_CLOSED,
        /** No account is or ever was below zero. */
        NO_NEGATIVE_BALANCES
    }

    /** Named explicitly, because the API documentation has only one namespace and simulations have checks as well. */
    @Schema(name = "ReconciliationCheck")
    public record Check(CheckCode code, boolean passed) {}

    /** An account whose stored balance differs from the balance derived from its entries. */
    public record Discrepancy(
            AccountRef account,
            long storedBalance,
            long derivedBalance,

            @Schema(description = "Stored minus derived balance.")
            long difference) {}
}
