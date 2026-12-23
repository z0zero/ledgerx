package io.github.z0zero.ledgerx.ledger;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** An immutable ledger transaction as the API presents it. */
public record Transaction(
        UUID id,
        TransactionType type,
        TransactionStatus status,
        @Nullable DeclineReason declineReason,
        long amount,
        @Schema(allowableValues = "IDR") String currency,
        AccountRef debitAccount,
        AccountRef creditAccount,

        @Schema(description = "Balance of the debited wallet when the transfer was declined, otherwise null.") @Nullable
        Long availableBalance,

        @Nullable String note,

        @Schema(description = "The request that created the transaction.")
        String requestId,

        @Schema(description = "The simulation run that made the payment. Null if it was made by hand.") @Nullable
        String origin,

        @Schema(description = "Id of that simulation run.") @Nullable
        UUID correlationId,

        Instant createdAt,

        @Schema(description = "The debit first, then the credit. Empty if declined.")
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
