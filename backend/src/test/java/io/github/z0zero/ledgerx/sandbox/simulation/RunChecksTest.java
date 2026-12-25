package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.Check.Unit;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.ActualOutcome;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.Drift;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;

/** Every test takes the observation of a flawless run, spoils one thing and names the checks that have to notice it. */
class RunChecksTest {

    @Test
    void aFlawlessRunPasses() {
        List<Check> checks = race().check();

        assertThat(checks)
                .extracting(Check::code, Check::label, Check::passed, Check::unit, Check::expected, Check::actual)
                .containsExactly(
                        tuple(CheckCode.COMPLETED, "Completed", true, Unit.COUNT, 1L, 1L),
                        tuple(CheckCode.DECLINED, "Declined", true, Unit.COUNT, 1L, 1L),
                        tuple(CheckCode.UNEXPECTED_ERRORS, "Unexpected errors", true, Unit.COUNT, 0L, 0L),
                        tuple(CheckCode.CONCURRENCY, "Requests in flight at once", true, Unit.COUNT, "At least 2", 2L),
                        tuple(CheckCode.SOURCE_BALANCE, "Wallet A balance", true, Unit.RUPIAH, 20_000L, 20_000L),
                        tuple(CheckCode.DESTINATION_BALANCE, "Wallet B balance", true, Unit.RUPIAH, 80_000L, 80_000L),
                        tuple(CheckCode.FUNDS_CONSERVED, "Total funds", true, Unit.RUPIAH, 100_000L, 100_000L),
                        tuple(CheckCode.LEDGER_ENTRIES, "Ledger entries", true, Unit.COUNT, 2L, 2L),
                        tuple(
                                CheckCode.ANSWERS_MATCH_LEDGER,
                                "Answers that differ from the ledger",
                                true,
                                Unit.COUNT,
                                0L,
                                0L),
                        tuple(CheckCode.LEDGER_BALANCED, "Ledger", true, Unit.STATE, "Balanced", "Balanced"),
                        tuple(CheckCode.NO_NEGATIVE_BALANCE, "Negative balances", true, Unit.COUNT, 0L, 0L));
        assertThat(RunChecks.verdict(checks)).isEqualTo(RunStatus.PASSED);
    }

    @Test
    void theWrongNumberOfTransfersFails() {
        assertFails(
                RunChecksTest::race,
                run -> run.outcomes = Map.of(Outcome.COMPLETED, 2),
                CheckCode.COMPLETED,
                CheckCode.DECLINED);
        assertFails(
                RunChecksTest::race,
                run -> run.outcomes = Map.of(Outcome.DECLINED, 2),
                CheckCode.COMPLETED,
                CheckCode.DECLINED);
    }

    @Test
    void anUnexpectedErrorFailsEvenIfEverythingElseIsRight() {
        assertFails(RunChecksTest::race, run -> run.errors = 1, CheckCode.UNEXPECTED_ERRORS);
    }

    @Test
    void requestsThatDidNotOverlapFail() {
        assertFails(RunChecksTest::race, run -> run.peakConcurrency = 1, CheckCode.CONCURRENCY);
    }

    @Test
    void aWrongBalanceFails() {
        assertFails(
                RunChecksTest::race,
                run -> run.balances = new FinalBalances(20_001, 79_999),
                CheckCode.SOURCE_BALANCE,
                CheckCode.DESTINATION_BALANCE);
    }

    @Test
    void moneyThatAppearsOrDisappearsFails() {
        assertFails(
                RunChecksTest::race,
                run -> run.balances = new FinalBalances(20_001, 80_000),
                CheckCode.SOURCE_BALANCE,
                CheckCode.FUNDS_CONSERVED);
        assertFails(
                RunChecksTest::race,
                run -> run.balances = new FinalBalances(20_000, 79_999),
                CheckCode.DESTINATION_BALANCE,
                CheckCode.FUNDS_CONSERVED);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1, 3, 4})
    void theWrongNumberOfLedgerEntriesFails(int entries) {
        assertFails(RunChecksTest::race, run -> run.entries = entries, CheckCode.LEDGER_ENTRIES);
    }

    /** Nothing else has to be wrong: two errors in opposite directions leave every total as it should be. */
    @Test
    void anAnswerThatTheLedgerDoesNotConfirmFails() {
        assertFails(RunChecksTest::race, run -> run.mismatchedAnswers = 1, CheckCode.ANSWERS_MATCH_LEDGER);
        assertFails(RunChecksTest::openEndedRun, run -> run.mismatchedAnswers = 2, CheckCode.ANSWERS_MATCH_LEDGER);
    }

    @Test
    void aLedgerOutOfBalanceFails() {
        assertFails(RunChecksTest::race, run -> run.balanced = false, CheckCode.LEDGER_BALANCED);
    }

    @Test
    void aNegativeBalanceFails() {
        assertFails(RunChecksTest::race, run -> run.negativeWallets = 1, CheckCode.NO_NEGATIVE_BALANCE);
    }

    @ParameterizedTest
    @EnumSource(names = {"REPLAYED", "REJECTED", "BLOCKED", "ROLLED_BACK"})
    void anOutcomeThatHasNoPlaceInTheScenarioIsListedAndFails(Outcome outcome) {
        assertFails(
                RunChecksTest::race,
                run -> run.outcomes = Map.of(Outcome.COMPLETED, 1, Outcome.DECLINED, 1, outcome, 1),
                CheckCode.valueOf(outcome.name()));
        assertFails(
                RunChecksTest::openEndedRun,
                run -> run.outcomes = Map.of(Outcome.COMPLETED, 3, Outcome.DECLINED, 1, outcome, 1),
                CheckCode.valueOf(outcome.name()));
    }

    @Test
    void aRepeatedPaymentThatWasExecutedAgainFails() {
        assertFails(
                () -> observe(ScenarioId.DUPLICATE_REQUESTS, run -> {
                    run.outcomes = Map.of(Outcome.COMPLETED, 1, Outcome.REPLAYED, 4);
                    run.balances = new FinalBalances(75_000, 25_000);
                    run.entries = 2;
                }),
                run -> run.outcomes = Map.of(Outcome.COMPLETED, 2, Outcome.REPLAYED, 3),
                CheckCode.COMPLETED,
                CheckCode.REPLAYED);
    }

    @Test
    void anAlteredPaymentThatWasNotRejectedFails() {
        SimulationConfig altered = Samples.duplicates(100_000, 25_000, 3, IdempotencyMode.SHARED_KEY_CHANGED_AMOUNT);
        assertFails(
                () -> observe(ScenarioId.DUPLICATE_REQUESTS, altered, run -> {
                    run.outcomes = Map.of(Outcome.COMPLETED, 1, Outcome.REJECTED, 2);
                    run.balances = new FinalBalances(75_000, 25_000);
                    run.entries = 2;
                }),
                run -> run.outcomes = Map.of(Outcome.COMPLETED, 1, Outcome.REJECTED, 1, Outcome.REPLAYED, 1),
                CheckCode.REPLAYED,
                CheckCode.REJECTED);
    }

    @Test
    void aCrashThatDidNotHappenFails() {
        SimulationConfig crash = Samples.crash(100_000, 40_000, Stage.AFTER_DEBIT, false);
        assertFails(
                () -> observe(ScenarioId.FAILED_TRANSACTION, crash, run -> {
                    run.outcomes = Map.of(Outcome.ROLLED_BACK, 1);
                    run.balances = new FinalBalances(100_000, 0);
                }),
                run -> run.outcomes = Map.of(Outcome.COMPLETED, 1),
                CheckCode.COMPLETED,
                CheckCode.ROLLED_BACK);
    }

    @Test
    void anAttemptThatWasNotBlockedFails() {
        Supplier<Observation> attempts = () -> observe(ScenarioId.UNAUTHORIZED_ACCESS, run -> {
            run.outcomes = Map.of(Outcome.BLOCKED, 5);
            run.balances = new FinalBalances(100_000, 0);
            run.peakConcurrency = 1;
        });

        assertThat(attempts.get().check())
                .extracting(Check::label)
                .containsExactly(
                        "Blocked",
                        "Unexpected errors",
                        "Private wallet balance",
                        "Wallet B balance",
                        "Total funds",
                        "Ledger entries",
                        "Answers that differ from the ledger",
                        "Ledger",
                        "Negative balances");
        assertFails(
                attempts,
                run -> {
                    run.outcomes = Map.of(Outcome.BLOCKED, 4);
                    run.errors = 1;
                },
                CheckCode.BLOCKED,
                CheckCode.UNEXPECTED_ERRORS);
    }

    @Test
    void withoutAPredictionNothingIsComparedWithAGuess() {
        assertThat(openEndedRun().check())
                .filteredOn(check -> check.passed() == null)
                .extracting(Check::code, Check::expected, Check::actual)
                .containsExactly(
                        tuple(CheckCode.COMPLETED, null, 3L),
                        tuple(CheckCode.DECLINED, null, 1L),
                        tuple(CheckCode.SOURCE_BALANCE, null, 40_000L),
                        tuple(CheckCode.DESTINATION_BALANCE, null, 160_000L));
    }

    @Test
    void withoutAPredictionTheInvariantsStillCount() {
        Supplier<Observation> openEnded = RunChecksTest::openEndedRun;
        assertFails(openEnded, run -> run.balances = new FinalBalances(40_000, 159_999), CheckCode.FUNDS_CONSERVED);
        assertFails(openEnded, run -> run.entries = 4, CheckCode.LEDGER_ENTRIES);
        assertFails(openEnded, run -> run.balanced = false, CheckCode.LEDGER_BALANCED);
        assertFails(openEnded, run -> run.negativeWallets = 2, CheckCode.NO_NEGATIVE_BALANCE);
        assertFails(openEnded, run -> run.peakConcurrency = 1, CheckCode.CONCURRENCY);
        assertFails(openEnded, run -> run.errors = 1, CheckCode.UNEXPECTED_ERRORS);
    }

    @Test
    void anInjectedErrorHasToBeReportedExactlyAndToDisappear() {
        Supplier<Observation> reconciled = () -> observe(ScenarioId.LEDGER_RECONCILIATION, run -> {
            run.outcomes = Map.of(Outcome.COMPLETED, 20);
            run.balances = new FinalBalances(100_000, 100_000);
            run.entries = 40;
            run.drift = new Drift("Wallet A", 7_000, true, 7_000, true);
        });

        assertThat(reconciled.get().check())
                .last()
                .isEqualTo(
                        new Check(CheckCode.DRIFT_DETECTED, "Tampering detected", true, Unit.RUPIAH, 7_000L, 7_000L));
        assertFails(
                reconciled, run -> run.drift = new Drift("Wallet A", 7_000, false, 0, true), CheckCode.DRIFT_DETECTED);
        assertFails(
                reconciled,
                run -> run.drift = new Drift("Wallet A", 7_000, true, 6_999, true),
                CheckCode.DRIFT_DETECTED);
        assertFails(
                reconciled,
                run -> run.drift = new Drift("Wallet A", 7_000, true, 7_000, false),
                CheckCode.DRIFT_DETECTED);
    }

    /** The flagship: two transfers of Rp80.000 compete for Rp100.000. */
    private static Observation race() {
        return observe(ScenarioId.CONCURRENT_TRANSFERS, run -> {
            run.outcomes = Map.of(Outcome.COMPLETED, 1, Outcome.DECLINED, 1);
            run.balances = new FinalBalances(20_000, 80_000);
            run.entries = 2;
        });
    }

    /** How many of these transfers complete depends on their order. */
    private static Observation openEndedRun() {
        return observe(ScenarioId.LEDGER_RECONCILIATION, Samples.config(100_000, 60_000, 4), run -> {
            run.outcomes = Map.of(Outcome.COMPLETED, 3, Outcome.DECLINED, 1);
            run.balances = new FinalBalances(40_000, 160_000);
            run.entries = 6;
        });
    }

    private static Observation observe(ScenarioId scenario, Consumer<Observation> result) {
        return observe(scenario, ScenarioCatalog.get(scenario).defaults(), result);
    }

    private static Observation observe(ScenarioId scenario, SimulationConfig config, Consumer<Observation> result) {
        Observation observation = new Observation(Samples.plan(scenario, config));
        result.accept(observation);
        return observation;
    }

    private static void assertFails(Supplier<Observation> flawless, Consumer<Observation> defect, CheckCode... failed) {
        assertThat(RunChecks.verdict(flawless.get().check())).isEqualTo(RunStatus.PASSED);

        Observation spoiled = flawless.get();
        defect.accept(spoiled);
        List<Check> checks = spoiled.check();

        assertThat(checks)
                .filteredOn(check -> Boolean.FALSE.equals(check.passed()))
                .extracting(Check::code)
                .containsExactly(failed);
        assertThat(RunChecks.verdict(checks)).isEqualTo(RunStatus.FAILED);
    }

    private static final class Observation {

        private final SimulationPlan plan;
        private Map<Outcome, Integer> outcomes = Map.of();
        private int errors;
        private int peakConcurrency = 2;
        private FinalBalances balances = new FinalBalances(0, 0);
        private int entries;
        private int mismatchedAnswers;
        private boolean balanced = true;
        private int negativeWallets;
        private @Nullable Drift drift;

        Observation(SimulationPlan plan) {
            this.plan = plan;
        }

        List<Check> check() {
            return RunChecks.evaluate(
                    plan,
                    plan.source().balance() + plan.destination().balance(),
                    new ActualOutcome(OutcomeCounts.of(outcomes), errors, peakConcurrency, balances),
                    mismatchedAnswers,
                    new LedgerObservation(balances, List.of(transferWithEntries()), negativeWallets, balanced),
                    drift);
        }

        private RecordedTransfer transferWithEntries() {
            return new RecordedTransfer(
                    UUID.randomUUID(),
                    "req_1",
                    Samples.RELEASED_AT,
                    1,
                    null,
                    IntStream.range(0, entries).mapToObj(Samples::entry).toList());
        }
    }
}
