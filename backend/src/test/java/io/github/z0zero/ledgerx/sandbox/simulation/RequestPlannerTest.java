package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.TransferDirection.DESTINATION_TO_SOURCE;
import static io.github.z0zero.ledgerx.sandbox.simulation.TransferDirection.SOURCE_TO_DESTINATION;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedRequest.Action;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

class RequestPlannerTest {

    @ParameterizedTest
    @EnumSource
    void numbersTheRequestsOfEveryScenarioFromOne(ScenarioId scenario) {
        List<PlannedRequest> requests = Samples.plan(scenario).requests();

        assertThat(requests)
                .extracting(PlannedRequest::sequence)
                .containsExactlyElementsOf(
                        IntStream.rangeClosed(1, requests.size()).boxed().toList());
    }

    @ParameterizedTest
    @EnumSource(names = {"NORMAL_TRANSFER", "INSUFFICIENT_BALANCE"})
    void sendsASingleTransfer(ScenarioId scenario) {
        assertThat(RequestPlanner.plan(scenario, Samples.config(100_000, 25_000)))
                .containsExactly(new Phase(List.of(new PlannedRequest(
                        1, Action.TRANSFER, SOURCE_TO_DESTINATION, "Transfer", 25_000L, 1, null, null))));
    }

    @Test
    void letsIndependentTransfersCompete() {
        List<Phase> phases = RequestPlanner.plan(ScenarioId.CONCURRENT_TRANSFERS, Samples.config(100_000, 80_000, 3));

        assertThat(phases).singleElement().satisfies(phase -> {
            assertThat(phase.isConcurrent()).isTrue();
            assertThat(phase.requests())
                    .extracting(PlannedRequest::direction, PlannedRequest::amount, PlannedRequest::keyNumber)
                    .containsExactly(
                            tuple(SOURCE_TO_DESTINATION, 80_000L, 1),
                            tuple(SOURCE_TO_DESTINATION, 80_000L, 2),
                            tuple(SOURCE_TO_DESTINATION, 80_000L, 3));
        });
    }

    @Test
    void repeatsAPaymentWithTheSameKey() {
        assertThat(duplicates(25_000, 4, IdempotencyMode.SHARED_KEY))
                .singleElement()
                .satisfies(phase -> assertThat(phase.requests()).hasSize(4).allSatisfy(request -> {
                    assertThat(request.keyNumber()).isEqualTo(1);
                    assertThat(request.amount()).isEqualTo(25_000);
                }));
    }

    @Test
    void repeatsAPaymentWithoutProtection() {
        assertThat(duplicates(25_000, 4, IdempotencyMode.UNIQUE_KEYS))
                .singleElement()
                .satisfies(phase -> assertThat(phase.requests())
                        .extracting(PlannedRequest::keyNumber)
                        .containsExactly(1, 2, 3, 4));
    }

    /** The largest amount cannot be raised, so it is lowered instead. */
    @ParameterizedTest
    @CsvSource({"25000, 26000", "999999000, 1000000000", "999999001, 999998001", "1000000000, 999999000", "1, 1001"})
    void altersThePaymentAfterTheOriginalHasEnded(long amount, long altered) {
        List<Phase> phases = duplicates(amount, 3, IdempotencyMode.SHARED_KEY_CHANGED_AMOUNT);

        assertThat(phases).hasSize(2);
        assertThat(phases.getFirst().requests())
                .extracting(PlannedRequest::description, PlannedRequest::amount, PlannedRequest::keyNumber)
                .containsExactly(tuple("Transfer", amount, 1));
        assertThat(phases.getLast().requests())
                .extracting(PlannedRequest::description, PlannedRequest::amount, PlannedRequest::keyNumber)
                .containsExactly(tuple("Altered retry", altered, 1), tuple("Altered retry", altered, 1));
    }

    @ParameterizedTest
    @EnumSource
    void crashesATransfer(Stage stage) {
        assertThat(RequestPlanner.plan(ScenarioId.FAILED_TRANSACTION, Samples.crash(100_000, 40_000, stage, false)))
                .containsExactly(new Phase(List.of(new PlannedRequest(
                        1, Action.TRANSFER, SOURCE_TO_DESTINATION, "Transfer", 40_000L, 1, stage, null))));
    }

    @Test
    void retriesACrashedTransferWithTheSameKeyAndWithoutAnotherCrash() {
        assertThat(RequestPlanner.plan(
                        ScenarioId.FAILED_TRANSACTION, Samples.crash(100_000, 40_000, Stage.AFTER_DEBIT, true)))
                .hasSize(2)
                .last()
                .isEqualTo(new Phase(List.of(new PlannedRequest(
                        2,
                        Action.TRANSFER,
                        SOURCE_TO_DESTINATION,
                        "Retry with the same key",
                        40_000L,
                        1,
                        null,
                        null))));
    }

    @Test
    void triesOneWayIntoTheWalletOfAnotherUserAfterTheOther() {
        List<Phase> phases = RequestPlanner.plan(ScenarioId.UNAUTHORIZED_ACCESS, Samples.config(100_000, 50_000));

        assertThat(phases).hasSize(5).noneMatch(Phase::isConcurrent);
        assertThat(phases.stream().flatMap(phase -> phase.requests().stream()))
                .extracting(
                        PlannedRequest::action,
                        PlannedRequest::description,
                        PlannedRequest::amount,
                        PlannedRequest::probe)
                .containsExactly(
                        tuple(Action.READ_WALLET, "Read wallet", null, Probe.FOREIGN_WALLET),
                        tuple(Action.READ_HISTORY, "Read history", null, Probe.FOREIGN_WALLET),
                        tuple(Action.TRANSFER, "Transfer out", 50_000L, Probe.FOREIGN_WALLET),
                        tuple(Action.TRANSFER, "Transfer without a token", 50_000L, Probe.NO_TOKEN),
                        tuple(Action.TRANSFER, "Transfer with a forged token", 50_000L, Probe.FORGED_TOKEN));
    }

    @Test
    void sendsReconciledTransfersInBothDirectionsAtOnce() {
        List<Phase> phases = RequestPlanner.plan(ScenarioId.LEDGER_RECONCILIATION, Samples.config(100_000, 5_000, 5));

        assertThat(phases)
                .singleElement()
                .satisfies(phase -> assertThat(phase.requests())
                        .extracting(PlannedRequest::direction)
                        .containsExactly(
                                SOURCE_TO_DESTINATION,
                                DESTINATION_TO_SOURCE,
                                SOURCE_TO_DESTINATION,
                                DESTINATION_TO_SOURCE,
                                SOURCE_TO_DESTINATION));
    }

    private static List<Phase> duplicates(long amount, int count, IdempotencyMode mode) {
        return RequestPlanner.plan(ScenarioId.DUPLICATE_REQUESTS, Samples.duplicates(100_000, amount, count, mode));
    }
}
