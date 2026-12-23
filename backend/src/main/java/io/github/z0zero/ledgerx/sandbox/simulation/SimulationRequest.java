package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

/** Asks for a run or its preview. */
record SimulationRequest(
        @NotNull(message = "Choose a scenario.") ScenarioId scenario,

        @NotNull(message = "Send the settings to change, or {} to keep the defaults.")
        @Schema(
                description =
                        "The settings to change. Everything else keeps the default of the scenario. Which settings a"
                                + " scenario has and how far they reach is part of the list of scenarios.")
        PartialSimulationConfig config) {

    /** The settings to change. Everything that is omitted or null keeps the default of the scenario. */
    record PartialSimulationConfig(
            @Nullable Long startingBalance,
            @Nullable Long amount,
            @Nullable Integer requestCount,
            @Nullable IdempotencyMode idempotency,
            @Nullable Stage faultStage,
            @Nullable Boolean retryAfterFailure,
            @Nullable Long driftAmount) {}
}
