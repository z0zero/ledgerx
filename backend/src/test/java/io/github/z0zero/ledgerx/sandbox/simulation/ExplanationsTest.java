package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedRequest.Action;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ExplanationsTest {

    private final PlannedRequest transfer = Samples.transfer(1, 1);
    private final RecordedTransfer moved = Samples.posted(transfer, 80_000, 100_000);

    @Test
    void namesTheMoneyThatMoved() {
        Exchange completed = Samples.answered(transfer, 201, "{}");

        assertThat(Explanations.reason(Outcome.COMPLETED, completed)).isNull();
        assertThat(Explanations.explain(Outcome.COMPLETED, completed, List.of(moved)))
                .isEqualTo("Rp80.000 moved from Wallet A to Wallet B.");
    }

    @Test
    void namesTheMoneyThatWasMissing() {
        Exchange declined = Samples.answered(transfer, 422, "{}");

        assertThat(Explanations.reason(Outcome.DECLINED, declined)).isEqualTo("Insufficient funds");
        assertThat(Explanations.explain(Outcome.DECLINED, declined, List.of(Samples.declined(transfer, 20_000))))
                .isEqualTo("Only Rp20.000 was available for this Rp80.000 transfer.");
    }

    @Test
    void explainsARepeatedPayment() {
        Exchange replayed = Samples.answered(transfer, 201, "{}");

        assertThat(Explanations.reason(Outcome.REPLAYED, replayed)).isEqualTo("Key already used");
        assertThat(Explanations.explain(Outcome.REPLAYED, replayed, List.of()))
                .isEqualTo("This key had already been used. The stored result was returned and nothing moved again.");
    }

    @Test
    void explainsAnAlteredPayment() {
        Exchange rejected = Samples.answered(transfer, 422, "{}");

        assertThat(Explanations.reason(Outcome.REJECTED, rejected)).isEqualTo("Key reused with another amount");
        assertThat(Explanations.explain(Outcome.REJECTED, rejected, List.of()))
                .isEqualTo(
                        "This key belongs to a transfer of another amount, so the request was refused. Nothing moved.");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
                    AFTER_DEBIT   | 1 | The transfer crashed after 1 ledger entry was written. PostgreSQL rolled everything back. Nothing moved.
                    BEFORE_COMMIT | 2 | The transfer crashed after 2 ledger entries were written. PostgreSQL rolled everything back. Nothing moved.
                    """)
    void explainsACrash(Stage stage, int entriesWritten, String explanation) {
        Exchange crashed =
                Samples.answered(Samples.crashingTransfer(stage), 500, "{\"entriesWritten\":" + entriesWritten + "}");

        assertThat(Explanations.reason(Outcome.ROLLED_BACK, crashed)).isEqualTo("Simulated crash");
        assertThat(Explanations.explain(Outcome.ROLLED_BACK, crashed, List.of()))
                .isEqualTo(explanation);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
                    TRANSFER    | FOREIGN_WALLET | Not your wallet | The wallet belongs to another user, so LedgerX answered as if it did not exist. Nothing moved.
                    READ_WALLET | FOREIGN_WALLET | Not your wallet | The wallet belongs to another user, so LedgerX answered as if it did not exist.
                    TRANSFER    | NO_TOKEN       | No access token | The request did not prove who sent it, so it was turned away. Nothing moved.
                    TRANSFER    | FORGED_TOKEN   | Forged token    | The token claimed to belong to the owner of the wallet, but its signature did not match. Nothing moved.
                    """)
    void explainsABlockedAttempt(Action action, Probe probe, String reason, String explanation) {
        Exchange blocked = Samples.answered(Samples.attempt(action, probe), 404, "{}");

        assertThat(Explanations.reason(Outcome.BLOCKED, blocked)).isEqualTo(reason);
        assertThat(Explanations.explain(Outcome.BLOCKED, blocked, List.of())).isEqualTo(explanation);
    }

    @Test
    void saysWhatIsNotKnown() {
        Exchange unanswered = Samples.unanswered(transfer);

        assertThat(Explanations.reason(Outcome.ERROR, unanswered)).isEqualTo("No answer");
        assertThat(Explanations.explain(Outcome.ERROR, unanswered, List.of()))
                .isEqualTo("No answer arrived, so it is unknown what became of this request.");
    }

    @Test
    void quotesAnAnswerThatShouldNotHaveCome() {
        Exchange surprising = Samples.answered(transfer, 409, "{\"code\":\"SIMULATION_WALLET\"}");

        assertThat(Explanations.reason(Outcome.ERROR, surprising)).isEqualTo("Unexpected answer");
        assertThat(Explanations.explain(Outcome.ERROR, surprising, List.of()))
                .isEqualTo(
                        "LedgerX answered with HTTP status 409 (SIMULATION_WALLET), which is not a correct answer to this"
                                + " request. Nothing moved.");
        assertThat(Explanations.explain(
                        Outcome.ERROR,
                        Samples.answered(Samples.attempt(Action.READ_WALLET, Probe.FOREIGN_WALLET), 200, "{}"),
                        List.of()))
                .isEqualTo("LedgerX answered with HTTP status 200, which is not a correct answer to this request.");
    }

    /** The ledger decides what is said about money, whatever the answer claims. */
    @Test
    void contradictsAnAnswerThatDoesNotFitTheLedger() {
        Exchange exchange = Samples.answered(transfer, 422, "{\"entriesWritten\":1}");
        List<RecordedTransfer> evidence = List.of(moved);

        assertThat(Explanations.explain(Outcome.COMPLETED, exchange, List.of()))
                .isEqualTo("LedgerX confirmed this transfer, but the ledger has no entries for it.");
        assertThat(Explanations.explain(Outcome.DECLINED, exchange, List.of()))
                .isEqualTo("LedgerX declined this transfer, but the ledger has no record of it.");
        assertThat(Explanations.explain(Outcome.REPLAYED, exchange, evidence))
                .isEqualTo("This key had already been used. The stored result was returned, but money moved again: "
                        + "Rp80.000 moved from Wallet A to Wallet B.");
        assertThat(Explanations.explain(Outcome.REJECTED, exchange, evidence))
                .endsWith("so the request was refused. Still, Rp80.000 moved from Wallet A to Wallet B.");
        assertThat(Explanations.explain(Outcome.ROLLED_BACK, exchange, evidence))
                .isEqualTo("The transfer crashed after 1 ledger entry was written."
                        + " Still, Rp80.000 moved from Wallet A to Wallet B.");
        assertThat(Explanations.explain(Outcome.ERROR, exchange, evidence))
                .endsWith("to this request. Still, Rp80.000 moved from Wallet A to Wallet B.");
    }

    @Test
    void namesEveryMovementOfARequestThatWasExecutedTwice() {
        assertThat(Explanations.explain(
                        Outcome.COMPLETED, Samples.answered(transfer, 201, "{}"), List.of(moved, moved)))
                .isEqualTo("Rp80.000 moved from Wallet A to Wallet B and Rp80.000 moved from Wallet A to Wallet B.");
    }
}
