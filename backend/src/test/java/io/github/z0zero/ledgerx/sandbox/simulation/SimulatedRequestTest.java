package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.ledger.AccountRef;
import io.github.z0zero.ledgerx.ledger.Direction;
import io.github.z0zero.ledgerx.ledger.LedgerEntry;
import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/** Compares answers to a transfer of Rp80.000 from Wallet A to Wallet B with what the ledger has recorded. */
class SimulatedRequestTest {

    private static final AccountRef A = Samples.WALLET_A;
    private static final AccountRef B = Samples.WALLET_B;

    private final PlannedRequest transfer = transfer(TransferDirection.SOURCE_TO_DESTINATION);

    @Test
    void theLedgerConfirmsATransferThatMovedTheRequestedAmount() {
        assertThat(isContradicted(Outcome.COMPLETED, moved(80_000, A, B))).isFalse();
    }

    @Test
    void theLedgerContradictsATransferThatMovedSomethingElse() {
        RecordedTransfer requested = moved(80_000, A, B);
        AccountRef other = new AccountRef(UUID.randomUUID(), "Another wallet", A.kind());

        assertThat(isContradicted(Outcome.COMPLETED)).as("nothing").isTrue();
        assertThat(isContradicted(Outcome.COMPLETED, moved(79_999, A, B)))
                .as("another amount")
                .isTrue();
        assertThat(isContradicted(Outcome.COMPLETED, moved(80_000, B, A)))
                .as("the other direction")
                .isTrue();
        assertThat(isContradicted(Outcome.COMPLETED, moved(80_000, A, other)))
                .as("to somebody else")
                .isTrue();
        assertThat(isContradicted(Outcome.COMPLETED, moved(80_000, other, B)))
                .as("from somebody else")
                .isTrue();
        assertThat(isContradicted(Outcome.COMPLETED, requested, requested))
                .as("twice")
                .isTrue();
    }

    @Test
    void theDirectionOfTheRequestCounts() {
        PlannedRequest back = transfer(TransferDirection.DESTINATION_TO_SOURCE);

        assertThat(isContradicted(back, Outcome.COMPLETED, moved(80_000, B, A))).isFalse();
        assertThat(isContradicted(back, Outcome.COMPLETED, moved(80_000, A, B))).isTrue();
    }

    @Test
    void onlyAWalletWithoutEnoughMoneyMayBeDeclined() {
        assertThat(isContradicted(Outcome.DECLINED, Samples.declined(transfer, 79_999)))
                .isFalse();
        assertThat(isContradicted(Outcome.DECLINED, Samples.declined(transfer, 80_000)))
                .as("exactly enough")
                .isTrue();
        assertThat(isContradicted(Outcome.DECLINED)).as("not recorded").isTrue();
        assertThat(isContradicted(Outcome.DECLINED, Samples.declined(transfer, 0), moved(80_000, A, B)))
                .as("moved anyway")
                .isTrue();
    }

    @ParameterizedTest
    @EnumSource(names = {"REPLAYED", "REJECTED", "BLOCKED", "ROLLED_BACK"})
    void nothingElseMayMoveMoney(Outcome outcome) {
        assertThat(isContradicted(outcome)).isFalse();
        assertThat(isContradicted(outcome, moved(80_000, A, B))).isTrue();
    }

    /** It is a failure of its own and would otherwise be counted twice. */
    @Test
    void anUnexpectedErrorPromisesNothing() {
        assertThat(isContradicted(Outcome.ERROR)).isFalse();
        assertThat(isContradicted(Outcome.ERROR, moved(80_000, A, B))).isFalse();
    }

    /** Request and answer carry what the explanation of any outcome refers to. */
    private static PlannedRequest transfer(TransferDirection direction) {
        return new PlannedRequest(
                1,
                PlannedRequest.Action.TRANSFER,
                direction,
                "Transfer",
                80_000L,
                1,
                Stage.AFTER_DEBIT,
                Probe.FOREIGN_WALLET);
    }

    private boolean isContradicted(Outcome outcome, RecordedTransfer... ledger) {
        return isContradicted(transfer, outcome, ledger);
    }

    private static boolean isContradicted(PlannedRequest planned, Outcome outcome, RecordedTransfer... ledger) {
        return SimulatedRequest.of(
                        Samples.answered(planned, 200, "{\"entriesWritten\":1}"),
                        outcome,
                        List.of(ledger),
                        Samples.RELEASED_AT)
                .contradictsLedger(A.id(), B.id());
    }

    private static RecordedTransfer moved(long amount, AccountRef from, AccountRef to) {
        return new RecordedTransfer(
                UUID.randomUUID(),
                "req_1",
                Samples.RELEASED_AT,
                null,
                List.of(
                        new LedgerEntry(1, from, Direction.DEBIT, amount, amount, 0),
                        new LedgerEntry(2, to, Direction.CREDIT, amount, 0, amount)));
    }
}
