package io.github.z0zero.ledgerx.ledger;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * An immutable ledger transaction as the API presents it.
 *
 * @param availableBalance balance seen under lock, only for declined transactions
 * @param origin where the money movement comes from if it was not made by hand, for example a simulation run
 * @param entries the debit first, then the credit; empty for declined transactions
 */
public record Transaction(
        UUID id,
        TransactionType type,
        TransactionStatus status,
        @Nullable DeclineReason declineReason,
        long amount,
        String currency,
        AccountRef debitAccount,
        AccountRef creditAccount,
        @Nullable Long availableBalance,
        @Nullable String note,
        String requestId,
        @Nullable String origin,
        @Nullable UUID correlationId,
        Instant createdAt,
        List<LedgerEntry> entries) {

    Transaction withEntries(List<LedgerEntry> newEntries) {
        return new Transaction(
                id,
                type,
                status,
                declineReason,
                amount,
                currency,
                debitAccount,
                creditAccount,
                availableBalance,
                note,
                requestId,
                origin,
                correlationId,
                createdAt,
                newEntries);
    }
}
