package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.sandbox.simulation.PlannedWallet.Owner;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedWallet.Role;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * A run and everything that was observed about it.
 *
 * @param number counts the runs of a workspace
 * @param durationMs from the release of the first request to the last answer, null until the run has ended
 * @param actual null until the run has ended
 * @param checks empty until the run has ended
 * @param requests in the order of the plan, empty until the run has ended
 * @param drift null if no error was injected
 */
record SimulationRun(
        UUID id,
        int number,
        ScenarioId scenario,
        SimulationConfig config,
        RunStatus status,
        Instant startedAt,
        @Nullable Instant finishedAt,
        @Nullable Double durationMs,
        List<RunWallet> wallets,
        ExpectedOutcome expected,
        @Nullable ActualOutcome actual,
        List<Check> checks,
        List<SimulatedRequest> requests,
        @Nullable Drift drift) {

    /** @param balanceAfter null until the run has ended */
    record RunWallet(
            Role role,
            UUID id,
            String name,
            Owner owner,
            long balanceBefore,
            @Nullable Long balanceAfter) {

        static RunWallet of(PlannedWallet planned, UUID id, long balance) {
            return new RunWallet(planned.role(), id, planned.name(), planned.owner(), balance, null);
        }

        RunWallet after(long balance) {
            return new RunWallet(role, id, name, owner, balanceBefore, balance);
        }
    }

    /**
     * @param errors requests that did not end with a defined answer
     * @param peakConcurrency the largest number of requests that were in flight at the same moment
     */
    record ActualOutcome(OutcomeCounts counts, int errors, int peakConcurrency, FinalBalances finalBalances) {}

    /**
     * A stored balance that was falsified to see whether reconciliation notices it.
     *
     * @param injected by how much the balance was raised
     * @param reportedDifference the difference that reconciliation reported for this wallet, 0 if it noticed nothing
     * @param revertedAfterwards whether the stored balance was the same as before once the transaction had been rolled back
     */
    record Drift(
            String walletName, long injected, boolean detected, long reportedDifference, boolean revertedAfterwards) {}

    /** A run without results, because it is still going on or never ended. */
    static SimulationRun unfinished(
            UUID id, int number, SimulationPlan plan, RunStatus status, Instant startedAt, List<RunWallet> wallets) {
        return new SimulationRun(
                id,
                number,
                plan.scenario().id(),
                plan.config(),
                status,
                startedAt,
                null,
                null,
                wallets,
                plan.expected(),
                null,
                List.of(),
                List.of(),
                null);
    }
}
