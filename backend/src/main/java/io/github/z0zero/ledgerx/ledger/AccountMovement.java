package io.github.z0zero.ledgerx.ledger;

import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** A transaction from the point of view of one account. Declined transactions have no balance after. */
public record AccountMovement(
        UUID transactionId,
        TransactionType type,
        TransactionStatus status,
        @Nullable DeclineReason declineReason,
        Direction direction,
        long amount,
        String counterparty,
        @Nullable Long balanceAfter,
        @Nullable String note,
        Instant createdAt) {}
