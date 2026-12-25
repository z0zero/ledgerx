package io.github.z0zero.ledgerx.activity;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** One line of the activity feed. */
public record ActivityItem(
        String id,
        Kind kind,
        Instant occurredAt,
        String title,

        @Schema(description = "What the activity was about.", example = "Wallet A to Wallet B")
        String subject,

        @Nullable Long amount,

        @Schema(description = "Effect on the total funds of the workspace.") @Nullable
        Flow flow,

        @Nullable Status status,

        @Schema(description = "The wallet that was created.") @Nullable
        UUID walletId,

        @Schema(description = "The ledger transaction behind a money movement.") @Nullable
        UUID transactionId,

        @Schema(description = "The run behind a simulation.") @Nullable
        UUID simulationRunId) {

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
