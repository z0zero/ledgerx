package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.ActualOutcome;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.Drift;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;

/**
 * Compares what was observed with what a correct LedgerX must do. The prediction rests on the settings alone, the observation
 * on answers and the database alone, so neither side can hide a mistake of the other.
 */
final class RunChecks {

    private static final int ENTRIES_PER_TRANSFER = 2;
    private static final int SMALLEST_RACE = 2;
    private static final String BALANCED = "Balanced";
    private static final String OUT_OF_BALANCE = "Out of balance";

    private RunChecks() {}

    /**
     * @param fundsBefore what both wallets held together before the first request
     * @param mismatchedAnswers how many requests left something else in the ledger than their answer says
     * @param drift null if no error was injected
     */
    static List<Check> evaluate(
            SimulationPlan plan,
            long fundsBefore,
            ActualOutcome actual,
            int mismatchedAnswers,
            LedgerObservation ledger,
            @Nullable Drift drift) {
        ExpectedOutcome expected = plan.expected();
        List<Check> checks = new ArrayList<>(outcomes(expected, actual.counts()));
        checks.add(Check.count(CheckCode.UNEXPECTED_ERRORS, "Unexpected errors", 0L, actual.errors()));
        if (plan.hasConcurrentPhase()) {
            checks.add(concurrency(actual.peakConcurrency()));
        }
        checks.addAll(balances(plan, actual.finalBalances()));
        checks.add(Check.rupiah(
                CheckCode.FUNDS_CONSERVED,
                "Total funds",
                fundsBefore,
                actual.finalBalances().source() + actual.finalBalances().destination()));
        // Without a prediction, the ledger still has to agree with the answers.
        OutcomeCounts decisive = expected.determinable() ? expected.counts() : actual.counts();
        checks.add(Check.count(
                CheckCode.LEDGER_ENTRIES,
                "Ledger entries",
                (long) ENTRIES_PER_TRANSFER * decisive.completed(),
                ledger.entryCount()));
        checks.add(Check.count(
                CheckCode.ANSWERS_MATCH_LEDGER, "Answers that differ from the ledger", 0L, mismatchedAnswers));
        checks.add(Check.state(
                CheckCode.LEDGER_BALANCED, "Ledger", BALANCED, ledger.balanced() ? BALANCED : OUT_OF_BALANCE));
        checks.add(Check.count(CheckCode.NO_NEGATIVE_BALANCE, "Negative balances", 0L, ledger.negativeWallets()));
        if (drift != null) {
            checks.add(detection(drift));
        }
        return List.copyOf(checks);
    }

    /** One wrong value is enough. Values without a prediction prove nothing and are ignored. */
    static RunStatus verdict(List<Check> checks) {
        return checks.stream().anyMatch(check -> Boolean.FALSE.equals(check.passed()))
                ? RunStatus.FAILED
                : RunStatus.PASSED;
    }

    /**
     * Only outcomes that should have happened or did happen are of interest. Without a prediction it is open how many transfers
     * complete and how many are declined, but nothing else may happen.
     */
    private static List<Check> outcomes(ExpectedOutcome expected, OutcomeCounts actual) {
        boolean open = !expected.determinable();
        OutcomeCounts predicted = open ? OutcomeCounts.of(Map.of()) : expected.counts();
        return Stream.of(
                        Check.count(
                                CheckCode.COMPLETED,
                                "Completed",
                                open ? null : (long) predicted.completed(),
                                actual.completed()),
                        Check.count(CheckCode.REPLAYED, "Replayed", (long) predicted.replayed(), actual.replayed()),
                        Check.count(
                                CheckCode.DECLINED,
                                "Declined",
                                open ? null : (long) predicted.declined(),
                                actual.declined()),
                        Check.count(CheckCode.REJECTED, "Rejected", (long) predicted.rejected(), actual.rejected()),
                        Check.count(CheckCode.BLOCKED, "Blocked", (long) predicted.blocked(), actual.blocked()),
                        Check.count(
                                CheckCode.ROLLED_BACK,
                                "Rolled back",
                                (long) predicted.rolledBack(),
                                actual.rolledBack()))
                .filter(count -> isPositive(count.expected()) || isPositive(count.actual()))
                .toList();
    }

    private static boolean isPositive(@Nullable Object count) {
        return count instanceof Long number && number > 0;
    }

    private static Check concurrency(int peak) {
        return new Check(
                CheckCode.CONCURRENCY,
                "Requests in flight at once",
                peak >= SMALLEST_RACE,
                Check.Unit.COUNT,
                "At least " + SMALLEST_RACE,
                (long) peak);
    }

    private static List<Check> balances(SimulationPlan plan, FinalBalances actual) {
        FinalBalances predicted = plan.expected().finalBalances();
        return List.of(
                Check.rupiah(
                        CheckCode.SOURCE_BALANCE,
                        plan.source().name() + " balance",
                        predicted == null ? null : predicted.source(),
                        actual.source()),
                Check.rupiah(
                        CheckCode.DESTINATION_BALANCE,
                        plan.destination().name() + " balance",
                        predicted == null ? null : predicted.destination(),
                        actual.destination()));
    }

    /** Reconciliation has to report exactly the injected error, and nothing of it may be left. */
    private static Check detection(Drift drift) {
        return new Check(
                CheckCode.DRIFT_DETECTED,
                "Tampering detected",
                drift.detected() && drift.reportedDifference() == drift.injected() && drift.revertedAfterwards(),
                Check.Unit.RUPIAH,
                drift.injected(),
                drift.reportedDifference());
    }
}
