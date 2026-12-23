package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.sandbox.simulation.PlannedWallet.Owner;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedWallet.Role;
import java.util.List;

/** Everything about a run that is known before it starts. A preview and the run itself share it, so they cannot disagree. */
record SimulationPlan(
        Scenario scenario,
        SimulationConfig config,
        PlannedWallet source,
        PlannedWallet destination,
        List<Phase> phases,
        ExpectedOutcome expected) {

    private static final String SOURCE_NAME = "Wallet A";
    private static final String DESTINATION_NAME = "Wallet B";
    private static final String FOREIGN_NAME = "Private wallet";

    static SimulationPlan of(Scenario scenario, SimulationConfig config) {
        long balance = config.startingBalance();
        PlannedWallet source = scenario.id() == ScenarioId.UNAUTHORIZED_ACCESS
                ? new PlannedWallet(Role.SOURCE, FOREIGN_NAME, Owner.ANOTHER_USER, balance)
                : new PlannedWallet(Role.SOURCE, SOURCE_NAME, Owner.YOU, balance);
        PlannedWallet destination = new PlannedWallet(
                Role.DESTINATION,
                DESTINATION_NAME,
                Owner.YOU,
                scenario.id() == ScenarioId.LEDGER_RECONCILIATION ? balance : 0);
        List<Phase> phases = RequestPlanner.plan(scenario.id(), config);
        int requestCount =
                phases.stream().mapToInt(phase -> phase.requests().size()).sum();
        return new SimulationPlan(
                scenario,
                config,
                source,
                destination,
                phases,
                ExpectedOutcomeCalculator.calculate(scenario.id(), config, requestCount));
    }

    List<PlannedRequest> requests() {
        return phases.stream().flatMap(phase -> phase.requests().stream()).toList();
    }

    boolean hasConcurrentPhase() {
        return phases.stream().anyMatch(Phase::isConcurrent);
    }
}
