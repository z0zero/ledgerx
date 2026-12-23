package io.github.z0zero.ledgerx.activity;

import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * One line of the activity feed.
 *
 * @param subject what the activity was about, for example {@code Wallet A}
 * @param amount whole rupiah, absent when no amount is involved
 * @param walletId the wallet that was created
 * @param transactionId the ledger transaction behind a money movement
 * @param simulationRunId the run behind a simulation
 */
public record ActivityItem(
        String id,
        Kind kind,
        Instant occurredAt,
        String title,
        String subject,
        @Nullable Long amount,
        @Nullable Flow flow,
        @Nullable Status status,
        @Nullable UUID walletId,
        @Nullable UUID transactionId,
        @Nullable UUID simulationRunId) {

    public enum Kind {
        WALLET_CREATED,
        TOP_UP,
        TRANSFER,
        SIMULATION
    }

    /** Effect on the total funds of the workspace. */
    public enum Flow {
        IN,
        NEUTRAL
    }

    public enum Status {
        POSTED,
        DECLINED,
        PASSED,
        FAILED,
        RUNNING,
        INTERRUPTED
    }
}
