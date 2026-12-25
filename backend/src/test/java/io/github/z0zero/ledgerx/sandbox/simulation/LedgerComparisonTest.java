package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.params.provider.Arguments.arguments;

import io.github.z0zero.ledgerx.ledger.AccountRef;
import io.github.z0zero.ledgerx.ledger.Direction;
import io.github.z0zero.ledgerx.ledger.LedgerEntry;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;

/** Compares answers to a transfer of Rp80.000 from Wallet A to Wallet B with what the ledger has recorded. */
class LedgerComparisonTest {

    private static final AccountRef A = Samples.WALLET_A;
    private static final AccountRef B = Samples.WALLET_B;
    private static final AccountRef SOMEBODY_ELSE = new AccountRef(UUID.randomUUID(), "Another wallet", A.kind());

    private static final PlannedRequest TRANSFER = Samples.transfer(1, 1);

    @Test
    void theLedgerConfirmsATransferThatMovedTheRequestedAmount() {
        assertThat(contradictsTruth(Outcome.COMPLETED, moved(80_000, A, B))).isFalse();
    }

    static Stream<Arguments> otherMovements() {
        return Stream.of(
                arguments("another amount", moved(79_999, A, B)),
                arguments("the other direction", moved(80_000, B, A)),
                arguments("to somebody else", moved(80_000, A, SOMEBODY_ELSE)),
                arguments("from somebody else", moved(80_000, SOMEBODY_ELSE, B)));
    }

    /** The answer describes correctly what happened, but this is not what was requested. */
    @ParameterizedTest(name = "{0}")
    @MethodSource("otherMovements")
    void theLedgerContradictsATransferThatMovedSomethingElse(String difference, RecordedTransfer transfer) {
        assertThat(contradictsTruth(Outcome.COMPLETED, transfer)).isTrue();
    }

    static Stream<Arguments> transfers() {
        return Stream.of(
                arguments(Outcome.COMPLETED, moved(80_000, A, B)),
                arguments(Outcome.DECLINED, declined(80_000, 79_999)));
    }

    /** One decision is announced, so there has to be exactly one. */
    @ParameterizedTest(name = "{0}")
    @MethodSource("transfers")
    void theLedgerHasToContainEveryDecisionOnce(Outcome outcome, RecordedTransfer transfer) {
        Exchange answered = Samples.answeredTruthfully(TRANSFER, new Interval(0, 1), transfer);

        assertThat(contradicts(answered, outcome, List.of(transfer))).isFalse();
        assertThat(contradicts(answered, outcome, List.of())).isTrue();
        assertThat(contradicts(answered, outcome, List.of(transfer, transfer))).isTrue();
        assertThat(contradicts(answered, outcome, List.of(transfer, moved(80_000, A, B))))
                .isTrue();
    }

    static Stream<Arguments> falseDescriptions() {
        RecordedTransfer completed = moved(80_000, A, B);
        RecordedTransfer declined = declined(80_000, 20_000);
        List<LedgerEntry> entries = completed.entries();
        return Stream.of(
                arguments("another transaction", completed, described(UUID.randomUUID(), 80_000, null, entries)),
                arguments("no transaction", completed, described(null, 80_000, null, entries)),
                arguments("another amount", completed, described(completed.id(), 1, null, entries)),
                arguments("no entries", completed, described(completed.id(), 80_000, null, List.of())),
                arguments("only one entry", completed, described(completed.id(), 80_000, null, entries.subList(0, 1))),
                arguments("another transaction", declined, described(UUID.randomUUID(), 80_000, 20_000L, List.of())),
                arguments("another amount", declined, described(declined.id(), 90_000, 20_000L, List.of())),
                arguments("another balance", declined, described(declined.id(), 80_000, 7L, List.of())),
                arguments("no balance", declined, described(declined.id(), 80_000, null, List.of())));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("falseDescriptions")
    void theAnswerHasToDescribeTheTransactionCorrectly(String lie, RecordedTransfer transfer, Answer answer) {
        Outcome outcome = transfer.entries().isEmpty() ? Outcome.DECLINED : Outcome.COMPLETED;
        Exchange answered = new Exchange(TRANSFER, null, answer, new Interval(0, 1));

        assertThat(contradicts(answered, outcome, List.of(transfer))).isTrue();
    }

    @Test
    void theDirectionOfTheRequestCounts() {
        PlannedRequest back = new PlannedRequest(
                1,
                PlannedRequest.Action.TRANSFER,
                TransferDirection.DESTINATION_TO_SOURCE,
                "Transfer",
                80_000L,
                1,
                null,
                null);

        assertThat(contradictsTruth(back, Outcome.COMPLETED, moved(80_000, B, A)))
                .isFalse();
        assertThat(contradictsTruth(back, Outcome.COMPLETED, moved(80_000, A, B)))
                .isTrue();
    }

    @Test
    void onlyAWalletWithoutEnoughMoneyMayBeDeclined() {
        assertThat(contradictsTruth(Outcome.DECLINED, declined(80_000, 79_999))).isFalse();
        assertThat(contradictsTruth(Outcome.DECLINED, declined(80_000, 80_000)))
                .as("exactly enough")
                .isTrue();
        assertThat(contradictsTruth(Outcome.DECLINED, declined(80_001, 80_000)))
                .as("another amount was declined")
                .isTrue();
    }

    @ParameterizedTest
    @EnumSource(names = {"REPLAYED", "REJECTED", "BLOCKED", "ROLLED_BACK"})
    void nothingElseMayLeaveATrace(Outcome outcome) {
        Exchange answered = Samples.answered(TRANSFER, 422, "{}");

        assertThat(contradicts(answered, outcome, List.of())).isFalse();
        assertThat(contradicts(answered, outcome, List.of(moved(80_000, A, B)))).isTrue();
        assertThat(contradicts(answered, outcome, List.of(declined(80_000, 0)))).isTrue();
    }

    /** It is a failure of its own and would otherwise be counted twice. */
    @Test
    void anUnexpectedErrorPromisesNothing() {
        Exchange unanswered = Samples.unanswered(TRANSFER);

        assertThat(contradicts(unanswered, Outcome.ERROR, List.of())).isFalse();
        assertThat(contradicts(unanswered, Outcome.ERROR, List.of(moved(80_000, A, B))))
                .isFalse();
    }

    private static boolean contradictsTruth(Outcome outcome, RecordedTransfer transfer) {
        return contradictsTruth(TRANSFER, outcome, transfer);
    }

    private static boolean contradictsTruth(PlannedRequest planned, Outcome outcome, RecordedTransfer transfer) {
        Exchange answered = Samples.answeredTruthfully(planned, new Interval(0, 1), transfer);
        return contradicts(answered, outcome, List.of(transfer));
    }

    private static boolean contradicts(Exchange exchange, Outcome outcome, List<RecordedTransfer> recorded) {
        return LedgerComparison.contradicts(exchange, outcome, recorded, A.id(), B.id());
    }

    private static Answer described(UUID id, long amount, Long available, List<LedgerEntry> entries) {
        return new Answer(
                new ReceivedResponse(200, List.of(), "{}"), false, null, id, amount, available, entries, null);
    }

    private static RecordedTransfer declined(long amount, long available) {
        return new RecordedTransfer(UUID.randomUUID(), "req_1", Samples.RELEASED_AT, amount, available, List.of());
    }

    private static RecordedTransfer moved(long amount, AccountRef from, AccountRef to) {
        return new RecordedTransfer(
                UUID.randomUUID(),
                "req_1",
                Samples.RELEASED_AT,
                amount,
                null,
                List.of(
                        new LedgerEntry(1, from, Direction.DEBIT, amount, amount, 0),
                        new LedgerEntry(2, to, Direction.CREDIT, amount, 0, amount)));
    }
}
