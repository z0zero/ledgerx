package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.ActualOutcome;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class RunEvaluatorTest {

    private static final Instant FINISHED_AT = Samples.RELEASED_AT.plusMillis(60);

    private final StartedRun run = Samples.started(Samples.plan(ScenarioId.CONCURRENT_TRANSFERS));
    private final PlannedRequest first = run.plan().requests().getFirst();
    private final PlannedRequest second = run.plan().requests().getLast();
    private final RecordedTransfer declined = Samples.declined(first, 20_000);
    private final RecordedTransfer posted = Samples.posted(second, 80_000, 100_000);
    private final Exchange decline = Samples.answered(
            first,
            new Interval(40_000, 30_123_456),
            422,
            "{\"code\":\"INSUFFICIENT_FUNDS\",\"transactionId\":\"" + declined.id() + "\"}");
    private final Exchange completion =
            Samples.answered(second, new Interval(900_000, 25_000_000), 201, "{\"id\":\"" + posted.id() + "\"}");

    @Test
    void combinesAnswersAndLedgerIntoAResult() {
        SimulationRun result = evaluate(List.of(decline, completion), List.of(posted, declined));

        assertThat(result.id()).isEqualTo(run.id());
        assertThat(result.number()).isEqualTo(run.number());
        assertThat(result.scenario()).isEqualTo(ScenarioId.CONCURRENT_TRANSFERS);
        assertThat(result.config()).isEqualTo(run.plan().config());
        assertThat(result.expected()).isEqualTo(run.plan().expected());
        assertThat(result.status()).isEqualTo(RunStatus.PASSED);
        assertThat(result.startedAt()).isEqualTo(run.startedAt());
        assertThat(result.finishedAt()).isEqualTo(FINISHED_AT);
        assertThat(result.durationMs()).isEqualTo(30.123);
        assertThat(result.wallets())
                .containsExactly(run.source().after(20_000), run.destination().after(80_000));
        assertThat(result.actual())
                .isEqualTo(new ActualOutcome(
                        OutcomeCounts.of(Map.of(Outcome.COMPLETED, 1, Outcome.DECLINED, 1)),
                        0,
                        2,
                        new FinalBalances(20_000, 80_000)));
        assertThat(result.drift()).isNull();
    }

    @Test
    void describesACompletedTransfer() {
        SimulatedRequest request = evaluate(List.of(decline, completion), List.of(posted, declined))
                .requests()
                .getLast();

        assertThat(request)
                .isEqualTo(new SimulatedRequest(
                        2,
                        PlannedRequest.Action.TRANSFER,
                        TransferDirection.SOURCE_TO_DESTINATION,
                        "Transfer",
                        Outcome.COMPLETED,
                        null,
                        "Rp80.000 moved from Wallet A to Wallet B.",
                        80_000L,
                        100_000L,
                        80_000L,
                        0.9,
                        24.1,
                        2.0,
                        201,
                        "req_2",
                        "key-2",
                        posted.id(),
                        posted.entries(),
                        completion.request(),
                        completion.answer().response()));
    }

    @Test
    void describesADeclinedTransfer() {
        SimulatedRequest request = evaluate(List.of(decline, completion), List.of(posted, declined))
                .requests()
                .getFirst();

        assertThat(request)
                .isEqualTo(new SimulatedRequest(
                        1,
                        PlannedRequest.Action.TRANSFER,
                        TransferDirection.SOURCE_TO_DESTINATION,
                        "Transfer",
                        Outcome.DECLINED,
                        "Insufficient funds",
                        "Only Rp20.000 was available for this Rp80.000 transfer.",
                        80_000L,
                        20_000L,
                        0L,
                        0.04,
                        30.083,
                        1.0,
                        422,
                        "req_1",
                        "key-1",
                        declined.id(),
                        List.of(),
                        decline.request(),
                        decline.answer().response()));
    }

    /** Nobody knows whether the money moved, so nothing is claimed about it. */
    @Test
    void leavesOpenWhatARequestWithoutAnAnswerDid() {
        SimulationRun result = evaluate(List.of(Samples.unanswered(first), completion), List.of(posted, declined));

        SimulatedRequest request = result.requests().getFirst();
        assertThat(request.outcome()).isEqualTo(Outcome.ERROR);
        assertThat(request.transferred()).isNull();
        assertThat(request.httpStatus()).isNull();
        assertThat(request.requestId()).isNull();
        assertThat(request.transactionId()).isNull();
        assertThat(request.decidedOffsetMs()).isNull();
        assertThat(request.response()).isNull();
        assertThat(result.actual().errors()).isEqualTo(1);
        assertThat(result.actual().counts().declined()).isZero();
        assertThat(result.status()).isEqualTo(RunStatus.FAILED);
    }

    /** The answers of this run look flawless. Only the ledger shows that the declined request took money as well. */
    @Test
    void showsMoneyThatARequestShouldNotHaveMoved() {
        RecordedTransfer secret = Samples.posted(first, 80_000, 80_000);
        SimulationRun result = evaluate(List.of(decline, completion), List.of(posted, declined, secret));

        assertThat(result.requests().getFirst().transferred()).isEqualTo(80_000);
        assertThat(result.requests().getFirst().entries()).isEqualTo(secret.entries());
        assertThat(result.checks())
                .filteredOn(check -> Boolean.FALSE.equals(check.passed()))
                .extracting(Check::code, Check::actual)
                .containsExactly(tuple(CheckCode.LEDGER_ENTRIES, 4L), tuple(CheckCode.ANSWERS_MATCH_LEDGER, 1L));
        assertThat(result.status()).isEqualTo(RunStatus.FAILED);
    }

    private SimulationRun evaluate(List<Exchange> exchanges, List<RecordedTransfer> transfers) {
        return RunEvaluator.evaluate(
                run,
                new RequestLog(Samples.RELEASED_AT, exchanges),
                new LedgerObservation(new FinalBalances(20_000, 80_000), transfers, 0, true),
                null,
                FINISHED_AT);
    }
}
