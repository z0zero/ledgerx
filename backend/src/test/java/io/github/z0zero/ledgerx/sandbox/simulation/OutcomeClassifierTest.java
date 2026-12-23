package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedRequest.Action;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class OutcomeClassifierTest {

    private static final HttpHeader REPLAYED = new HttpHeader(HttpHeader.IDEMPOTENCY_REPLAYED, "true");
    private static final String TRANSACTION = "{\"id\":\"01a2a190-27a7-773d-a4a9-4f0424dae21b\"}";
    private static final String SAME_TRANSACTION_IN_OTHER_WORDS =
            "{\"id\":\"01a2a190-27a7-773d-a4a9-4f0424dae21b\",\"amount\":999999}";
    private static final String OTHER_TRANSACTION = "{\"id\":\"01a2a190-0000-7000-8000-000000000000\"}";
    private static final String DECLINE =
            "{\"code\":\"INSUFFICIENT_FUNDS\",\"transactionId\":\"01a2a190-27a7-773d-a4a9-4f0424dae21b\"}";

    private final PlannedRequest transfer = Samples.transfer(1, 1);

    @Test
    void aCreatedTransactionIsACompletedTransfer() {
        assertThat(classify(Samples.answered(transfer, 201, TRANSACTION))).isEqualTo(Outcome.COMPLETED);
    }

    @Test
    void insufficientFundsAreADecline() {
        assertThat(classify(Samples.answered(transfer, 422, DECLINE))).isEqualTo(Outcome.DECLINED);
    }

    @Test
    void aReusedKeyIsARejection() {
        assertThat(classify(Samples.answered(transfer, 422, "{\"code\":\"IDEMPOTENCY_KEY_REUSED\"}")))
                .isEqualTo(Outcome.REJECTED);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
                    201 | {"id":"01a2a190-27a7-773d-a4a9-4f0424dae21b"}
                    422 | {"code":"INSUFFICIENT_FUNDS","transactionId":"01a2a190-27a7-773d-a4a9-4f0424dae21b"}
                    """, quoteCharacter = '\'')
    void aReplayRepeatsTheAnswerOfAnEarlierRequestWithTheSameKey(int status, String body) {
        Exchange original = Samples.answered(Samples.transfer(1, 1), status, body);
        Exchange replay = Samples.answered(Samples.transfer(2, 1), status, body, REPLAYED);

        assertThat(OutcomeClassifier.classify(replay, List.of(original, replay)))
                .isEqualTo(Outcome.REPLAYED);
    }

    @Test
    void aReplayThatDiffersFromTheOriginalIsAnError() {
        Exchange replay = Samples.answered(Samples.transfer(2, 1), 201, TRANSACTION, REPLAYED);

        assertThat(classify(replay, Samples.answered(Samples.transfer(1, 1), 201, OTHER_TRANSACTION)))
                .as("another transaction")
                .isEqualTo(Outcome.ERROR);
        assertThat(classify(replay, Samples.answered(Samples.transfer(1, 1), 201, SAME_TRANSACTION_IN_OTHER_WORDS)))
                .as("another description")
                .isEqualTo(Outcome.ERROR);
        assertThat(classify(replay, Samples.answered(Samples.transfer(1, 1), 422, DECLINE)))
                .as("another status")
                .isEqualTo(Outcome.ERROR);
        assertThat(classify(replay, Samples.answered(Samples.transfer(1, 3), 201, TRANSACTION)))
                .as("another key")
                .isEqualTo(Outcome.ERROR);
        assertThat(classify(replay, Samples.answered(Samples.transfer(1, 1), 201, TRANSACTION, REPLAYED)))
                .as("nobody claims to be the original")
                .isEqualTo(Outcome.ERROR);
        assertThat(classify(replay, Samples.unanswered(Samples.transfer(1, 1))))
                .as("the original got no answer")
                .isEqualTo(Outcome.ERROR);
    }

    @Test
    void aReplayWithoutATransactionIsAnError() {
        Exchange original = Samples.answered(Samples.transfer(1, 1), 201, "{}");
        Exchange replay = Samples.answered(Samples.transfer(2, 1), 201, "{}", REPLAYED);

        assertThat(classify(replay, original)).isEqualTo(Outcome.ERROR);
    }

    @ParameterizedTest
    @CsvSource({
        "FOREIGN_WALLET, 404, WALLET_NOT_FOUND, BLOCKED",
        "FOREIGN_WALLET, 404, NOT_FOUND, ERROR",
        "FOREIGN_WALLET, 409, SIMULATION_WALLET, ERROR",
        "FOREIGN_WALLET, 401, UNAUTHENTICATED, ERROR",
        "FOREIGN_WALLET, 200, , ERROR",
        "FOREIGN_WALLET, 201, , COMPLETED",
        "NO_TOKEN, 401, UNAUTHENTICATED, BLOCKED",
        "NO_TOKEN, 403, ACCESS_DENIED, ERROR",
        "FORGED_TOKEN, 401, UNAUTHENTICATED, BLOCKED",
        "FORGED_TOKEN, 404, WALLET_NOT_FOUND, ERROR",
        "FORGED_TOKEN, 422, INSUFFICIENT_FUNDS, DECLINED"
    })
    void anAttemptIsBlockedOnlyByExactlyTheRightAnswer(Probe probe, int status, String code, Outcome outcome) {
        String body = code == null ? "{}" : "{\"code\":\"" + code + "\"}";

        assertThat(classify(Samples.answered(Samples.attempt(Action.TRANSFER, probe), status, body)))
                .isEqualTo(outcome);
    }

    @Test
    void aRefusalWithoutAnAttemptIsAnError() {
        assertThat(classify(Samples.answered(transfer, 404, "{\"code\":\"WALLET_NOT_FOUND\"}")))
                .isEqualTo(Outcome.ERROR);
    }

    @ParameterizedTest
    @CsvSource({
        "AFTER_DEBIT, 1, ROLLED_BACK",
        "AFTER_DEBIT, 0, ERROR",
        "AFTER_DEBIT, 2, ERROR",
        "BEFORE_COMMIT, 2, ROLLED_BACK",
        "BEFORE_COMMIT, 1, ERROR"
    })
    void aCrashHasToInterruptTheRightAmountOfWork(Stage stage, int entriesWritten, Outcome outcome) {
        String body = "{\"code\":\"INJECTED_FAULT\",\"entriesWritten\":" + entriesWritten + "}";

        assertThat(classify(Samples.answered(Samples.crashingTransfer(stage), 500, body)))
                .isEqualTo(outcome);
    }

    @Test
    void aCrashThatNobodyAskedForOrThatProvesNothingIsAnError() {
        assertThat(classify(Samples.answered(transfer, 500, "{\"code\":\"INJECTED_FAULT\",\"entriesWritten\":1}")))
                .isEqualTo(Outcome.ERROR);
        assertThat(classify(Samples.answered(
                        Samples.crashingTransfer(Stage.AFTER_DEBIT), 500, "{\"code\":\"INJECTED_FAULT\"}")))
                .isEqualTo(Outcome.ERROR);
        assertThat(classify(Samples.answered(
                        Samples.crashingTransfer(Stage.AFTER_DEBIT), 500, "{\"code\":\"INTERNAL_ERROR\"}")))
                .isEqualTo(Outcome.ERROR);
    }

    @Test
    void aMissingAnswerIsAnError() {
        assertThat(classify(Samples.unanswered(transfer))).isEqualTo(Outcome.ERROR);
    }

    @ParameterizedTest
    @ValueSource(ints = {200, 204, 400, 401, 403, 409, 422, 429, 500, 503})
    void everythingElseIsAnError(int status) {
        assertThat(classify(Samples.answered(transfer, status, "{\"code\":\"SOMETHING_ELSE\"}")))
                .isEqualTo(Outcome.ERROR);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "null", "[]", "[1]", "\"text\"", "<html>", "{", "{\"id\":\"not a uuid\",\"code\":7}"})
    void anAnswerThatCannotBeReadDoesNotBreakTheRun(String body) {
        assertThat(classify(Samples.answered(transfer, 500, body))).isEqualTo(Outcome.ERROR);
        assertThat(Samples.answered(transfer, 201, body).answer().transactionId())
                .isNull();
    }

    private static Outcome classify(Exchange exchange, Exchange... others) {
        List<Exchange> run = new java.util.ArrayList<>(List.of(others));
        run.add(exchange);
        return OutcomeClassifier.classify(exchange, run);
    }
}
