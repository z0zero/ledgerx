package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import org.jspecify.annotations.Nullable;

/**
 * The settings of a run. Those that the scenario does not use are null.
 *
 * @param startingBalance whole rupiah in the source wallet, in a reconciliation run in both wallets
 * @param amount whole rupiah per request
 * @param driftAmount whole rupiah by which a stored balance is falsified, 0 to leave it alone
 */
record SimulationConfig(
        @Nullable Long startingBalance,
        @Nullable Long amount,
        @Nullable Integer requestCount,
        @Nullable IdempotencyMode idempotency,
        @Nullable Stage faultStage,
        @Nullable Boolean retryAfterFailure,
        @Nullable Long driftAmount) {

    boolean falsifiesABalance() {
        return driftAmount != null && driftAmount > 0;
    }
}
