package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.BLOCKED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.COMPLETED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.DECLINED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.REJECTED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.REPLAYED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.ROLLED_BACK;
import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

class ExpectedOutcomeCalculatorTest {

    /** The first case is the example of the product: 50 requests of Rp10.000 compete for Rp100.000. */
    @ParameterizedTest
    @CsvSource({
        "100000, 10000, 50, 10, 40",
        "100000, 80000, 2, 1, 1",
        "100000, 50000, 2, 2, 0",
        "100000, 33333, 5, 3, 2",
        "100000, 100000, 3, 1, 2",
        "100000, 100001, 3, 0, 3",
        "0, 1, 4, 0, 4",
        "1000000000, 1000000000, 50, 1, 49",
        "1000000000, 1, 50, 50, 0"
    })
    void completesAsManyTransfersAsTheBalanceCovers(
            long balance, long amount, int requests, int completed, int declined) {
        ExpectedOutcome expected = expect(ScenarioId.CONCURRENT_TRANSFERS, Samples.config(balance, amount, requests));

        assertExpected(
                expected,
                Map.of(COMPLETED, completed, DECLINED, declined),
                balance - completed * amount,
                completed * amount);
        assertThat(expected.basis()).isEqualTo("Based on the starting balance.");
    }

    @ParameterizedTest
    @CsvSource({"100000, 25000, 75000, 25000, COMPLETED", "50000, 80000, 50000, 0, DECLINED", "0, 1, 0, 0, DECLINED"})
    void decidesASingleTransferByTheBalance(long balance, long amount, long source, long destination, Outcome outcome) {
        assertExpected(
                expect(ScenarioId.NORMAL_TRANSFER, Samples.config(balance, amount)),
                Map.of(outcome, 1),
                source,
                destination);
        assertExpected(
                expect(ScenarioId.INSUFFICIENT_BALANCE, Samples.config(balance, amount)),
                Map.of(outcome, 1),
                source,
                destination);
    }

    @Test
    void movesARepeatedPaymentOnce() {
        assertExpected(
                duplicates(100_000, 25_000, 5, IdempotencyMode.SHARED_KEY),
                Map.of(COMPLETED, 1, REPLAYED, 4),
                75_000,
                25_000);
        assertExpected(
                duplicates(100_000, 25_000, 5, IdempotencyMode.SHARED_KEY_CHANGED_AMOUNT),
                Map.of(COMPLETED, 1, REJECTED, 4),
                75_000,
                25_000);
    }

    @Test
    void repeatsADeclineWithoutEnoughMoney() {
        assertExpected(
                duplicates(10_000, 25_000, 5, IdempotencyMode.SHARED_KEY), Map.of(DECLINED, 1, REPLAYED, 4), 10_000, 0);
        assertExpected(
                duplicates(10_000, 25_000, 5, IdempotencyMode.SHARED_KEY_CHANGED_AMOUNT),
                Map.of(DECLINED, 1, REJECTED, 4),
                10_000,
                0);
    }

    @Test
    void movesARepeatedPaymentAgainWithoutProtection() {
        assertExpected(
                duplicates(100_000, 25_000, 5, IdempotencyMode.UNIQUE_KEYS),
                Map.of(COMPLETED, 4, DECLINED, 1),
                0,
                100_000);
    }

    @ParameterizedTest
    @EnumSource
    void rollsACrashBack(Stage stage) {
        assertExpected(crash(100_000, stage, false), Map.of(ROLLED_BACK, 1), 100_000, 0);
        assertExpected(crash(100_000, stage, true), Map.of(ROLLED_BACK, 1, COMPLETED, 1), 60_000, 40_000);
    }

    /** The transfer never gets as far as the crash, and the decline is what the key remembers. */
    @ParameterizedTest
    @EnumSource
    void declinesBeforeTheCrashWithoutEnoughMoney(Stage stage) {
        assertExpected(crash(39_999, stage, false), Map.of(DECLINED, 1), 39_999, 0);
        assertExpected(crash(39_999, stage, true), Map.of(DECLINED, 1, REPLAYED, 1), 39_999, 0);
    }

    @Test
    void blocksEveryAttemptToReachAnotherWallet() {
        ExpectedOutcome expected = expect(ScenarioId.UNAUTHORIZED_ACCESS, Samples.config(100_000, 50_000));

        assertExpected(expected, Map.of(BLOCKED, 5), 100_000, 0);
        assertThat(expected.basis()).isEqualTo("Based on who owns the wallet.");
    }

    @Test
    void tellsWhatDecidesTheOutcome() {
        assertThat(duplicates(100_000, 25_000, 5, IdempotencyMode.SHARED_KEY).basis())
                .isEqualTo("Based on the starting balance and the shared key.");
        assertThat(duplicates(100_000, 25_000, 5, IdempotencyMode.UNIQUE_KEYS).basis())
                .isEqualTo("Based on the starting balance.");
        assertThat(crash(100_000, Stage.AFTER_DEBIT, true).basis())
                .isEqualTo("Based on the starting balance and the simulated crash.");
        assertThat(crash(39_999, Stage.AFTER_DEBIT, true).basis()).isEqualTo("Based on the starting balance.");
    }

    @ParameterizedTest
    @CsvSource({
        "100000, 5000, 20, 20, 0, 100000, 100000",
        "100000, 5000, 7, 7, 0, 95000, 105000",
        "50000, 5000, 20, 20, 0, 50000, 50000",
        "4999, 5000, 20, 0, 20, 4999, 4999",
        "0, 1, 3, 0, 3, 0, 0"
    })
    void isCertainAboutTransfersInBothDirectionsAtTheExtremes(
            long balance, long amount, int requests, int completed, int declined, long source, long destination) {
        assertExpected(
                expect(ScenarioId.LEDGER_RECONCILIATION, Samples.config(balance, amount, requests)),
                Map.of(COMPLETED, completed, DECLINED, declined),
                source,
                destination);
    }

    @ParameterizedTest
    @CsvSource({"49999, 5000, 20", "5000, 5000, 3", "100000, 60000, 4"})
    void makesNoPredictionWhenTheOrderDecides(long balance, long amount, int requests) {
        assertThat(expect(ScenarioId.LEDGER_RECONCILIATION, Samples.config(balance, amount, requests)))
                .isEqualTo(new ExpectedOutcome(false, "Depends on the order in which the transfers run.", null, null));
    }

    @Test
    void expectsReconciliationToDetectTamperingWhateverTheTransfersDo() {
        assertThat(expect(ScenarioId.LEDGER_RECONCILIATION, Samples.tampered(100_000, 5_000, 20, 7_000))
                        .basis())
                .isEqualTo("Based on the starting balance. Reconciliation has to detect the simulated tampering.");
        assertThat(expect(ScenarioId.LEDGER_RECONCILIATION, Samples.tampered(49_999, 5_000, 20, 1))
                        .basis())
                .isEqualTo("Depends on the order in which the transfers run."
                        + " Reconciliation has to detect the simulated tampering.");
        assertThat(expect(ScenarioId.LEDGER_RECONCILIATION, Samples.tampered(100_000, 5_000, 20, 0))
                        .basis())
                .isEqualTo("Based on the starting balance.");
    }

    /** Plays through every order of execution instead of trusting the formula. */
    @Test
    void predictsTransfersInBothDirectionsExactlyWhenEveryOrderEndsTheSameWay() {
        for (int requests = 2; requests <= 7; requests++) {
            for (long balance = 0; balance <= 9; balance++) {
                for (long amount = 1; amount <= 4; amount++) {
                    int backward = requests / 2;
                    Set<Ending> endings = new HashSet<>();
                    playEveryOrder(requests - backward, backward, amount, new Ending(balance, balance, 0, 0), endings);

                    ExpectedOutcome expected =
                            expect(ScenarioId.LEDGER_RECONCILIATION, Samples.config(balance, amount, requests));

                    assertThat(expected.determinable()).isEqualTo(endings.size() == 1);
                    if (expected.determinable()) {
                        assertThat(endings)
                                .containsExactly(new Ending(
                                        expected.finalBalances().source(),
                                        expected.finalBalances().destination(),
                                        expected.counts().completed(),
                                        expected.counts().declined()));
                    }
                }
            }
        }
    }

    private record Ending(long source, long destination, int completed, int declined) {

        Ending moveForward(long amount) {
            return source >= amount
                    ? new Ending(source - amount, destination + amount, completed + 1, declined)
                    : new Ending(source, destination, completed, declined + 1);
        }

        Ending moveBackward(long amount) {
            return destination >= amount
                    ? new Ending(source + amount, destination - amount, completed + 1, declined)
                    : new Ending(source, destination, completed, declined + 1);
        }
    }

    private static void playEveryOrder(int forward, int backward, long amount, Ending current, Set<Ending> endings) {
        if (forward == 0 && backward == 0) {
            endings.add(current);
        }
        if (forward > 0) {
            playEveryOrder(forward - 1, backward, amount, current.moveForward(amount), endings);
        }
        if (backward > 0) {
            playEveryOrder(forward, backward - 1, amount, current.moveBackward(amount), endings);
        }
    }

    private static ExpectedOutcome duplicates(long balance, long amount, int requests, IdempotencyMode mode) {
        return expect(ScenarioId.DUPLICATE_REQUESTS, Samples.duplicates(balance, amount, requests, mode));
    }

    private static ExpectedOutcome crash(long balance, Stage stage, boolean retry) {
        return expect(ScenarioId.FAILED_TRANSACTION, Samples.crash(balance, 40_000, stage, retry));
    }

    private static ExpectedOutcome expect(ScenarioId scenario, SimulationConfig config) {
        return Samples.plan(scenario, config).expected();
    }

    private static void assertExpected(
            ExpectedOutcome expected, Map<Outcome, Integer> counts, long source, long destination) {
        assertThat(expected.determinable()).isTrue();
        assertThat(expected.counts()).isEqualTo(OutcomeCounts.of(counts));
        assertThat(expected.finalBalances()).isEqualTo(new FinalBalances(source, destination));
    }
}
