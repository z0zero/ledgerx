package io.github.z0zero.ledgerx.system;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** The state of the running application. */
record SystemMetrics(
        Instant collectedAt,

        @Schema(description = "When the application began to accept requests.")
        Instant startedAt,

        long uptimeSeconds,
        String version,
        DatabaseMetrics database,
        TrafficMetrics traffic,
        ConnectionPoolMetrics connectionPool,

        @Schema(description = "Payment requests since the start.")
        TransactionTotals transactions,

        MemoryMetrics memory) {

    enum DatabaseStatus {
        UP,
        DOWN
    }

    record DatabaseMetrics(
            DatabaseStatus status,
            @Nullable String version,

            @Schema(description = "Duration of one round trip, without the wait for a free connection.") @Nullable
            Double pingMs) {}

    record TrafficMetrics(
            long windowSeconds,
            long requests,

            @Schema(description = "Average over the window, or over the time since the start while that is shorter.")
            double requestsPerSecond,

            @Schema(description = "Null without requests.") LatencyMetrics latencyMs,
            long clientErrors,
            long serverErrors,
            long injectedFaults,

            @Schema(description = "Share of all requests, between 0 and 1.")
            double serverErrorRate,

            @Schema(description = "The window in steps of five seconds, oldest first.")
            List<TrafficSample> series) {}

    record LatencyMetrics(
            @Nullable Double p50,
            @Nullable Double p95,
            @Nullable Double p99,
            @Nullable Double max) {}

    record TrafficSample(
            @Schema(description = "Start of the step.") Instant at, long requests, long serverErrors) {}

    record ConnectionPoolMetrics(
            int active,
            int idle,

            @Schema(description = "Requests that wait for a connection.")
            int pending,

            int total,
            int max) {}

    record TransactionTotals(long posted, long declined, long replayed, long keyConflicts, long rolledBack) {}

    record MemoryMetrics(long heapUsedBytes, long heapMaxBytes) {}
}
