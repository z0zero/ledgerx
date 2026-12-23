package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * An experiment and what can be changed about it.
 *
 * @param question what the experiment answers
 */
record Scenario(
        ScenarioId id, String title, String question, SimulationConfig defaults, Limits limits, Options options) {

    /** The allowed range of every number. Null for a setting that the scenario does not offer. */
    record Limits(
            @Nullable Range startingBalance,
            @Nullable Range amount,
            @Nullable Range requestCount,
            @Nullable Range driftAmount) {}

    /** The choices of the other settings. Empty or false for a setting that the scenario does not offer. */
    record Options(List<IdempotencyMode> idempotency, List<Stage> faultStage, boolean retryAfterFailure) {}

    record Range(long min, long max) {

        boolean includes(long value) {
            return value >= min && value <= max;
        }
    }
}
