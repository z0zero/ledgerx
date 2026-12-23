package io.github.z0zero.ledgerx.sandbox.simulation;

import java.util.List;
import java.util.Objects;

/**
 * What a run would do and how it should end. Nothing is created and nothing is moved.
 *
 * @param totalRequested sum of the amounts of all planned transfers
 */
record SimulationPreview(
        ScenarioId scenario,
        SimulationConfig config,
        int requestCount,
        List<Lane> lanes,
        long totalRequested,
        List<PlannedWallet> wallets,
        ExpectedOutcome expected) {

    static SimulationPreview of(SimulationPlan plan) {
        List<PlannedRequest> requests = plan.requests();
        return new SimulationPreview(
                plan.scenario().id(),
                plan.config(),
                requests.size(),
                Lane.of(requests),
                requests.stream()
                        .map(PlannedRequest::amount)
                        .filter(Objects::nonNull)
                        .mapToLong(Long::longValue)
                        .sum(),
                List.of(plan.source(), plan.destination()),
                plan.expected());
    }
}
