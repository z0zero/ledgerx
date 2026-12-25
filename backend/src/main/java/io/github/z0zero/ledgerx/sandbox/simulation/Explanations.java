package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.Direction;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedRequest.Action;
import io.github.z0zero.ledgerx.shared.money.Money;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * Says in plain words what happened to a request. Whether money moved is always taken from the ledger entries, never from the
 * answer, so a sentence cannot repeat a false claim.
 */
final class Explanations {

    private Explanations() {}

    static @Nullable String reason(Outcome outcome, Exchange exchange) {
        return switch (outcome) {
            case COMPLETED -> null;
            case REPLAYED -> "Key already used";
            case DECLINED -> "Insufficient funds";
            case REJECTED -> "Key reused with another amount";
            case BLOCKED ->
                switch (exchange.planned().probe()) {
                    case FOREIGN_WALLET -> "Not your wallet";
                    case NO_TOKEN -> "No access token";
                    case FORGED_TOKEN -> "Forged token";
                };
            case ROLLED_BACK -> "Simulated crash";
            case ERROR -> exchange.answer() == null ? "No answer" : "Unexpected answer";
        };
    }

    /** @param transfers what this request left in the ledger */
    static String explain(Outcome outcome, Exchange exchange, List<RecordedTransfer> transfers) {
        PlannedRequest planned = exchange.planned();
        Answer answer = exchange.answer();
        String movement = movement(transfers);
        boolean moved = !movement.isEmpty();
        return switch (outcome) {
            case COMPLETED ->
                moved ? movement + "." : "LedgerX confirmed this transfer, but the ledger has no entries for it.";
            case REPLAYED ->
                "This key had already been used. The stored result was returned"
                        + (moved ? ", but money moved again: " + movement + "." : " and nothing moved again.");
            case DECLINED -> decline(planned, transfers) + (moved ? contradiction(movement) : "");
            case REJECTED ->
                "This key belongs to a transfer of another amount, so the request was refused."
                        + consequence(planned, movement);
            case BLOCKED -> refusal(planned.probe()) + consequence(planned, movement);
            case ROLLED_BACK ->
                crash(answer.entriesWritten())
                        + (moved ? contradiction(movement) : " PostgreSQL rolled everything back. Nothing moved.");
            case ERROR ->
                answer == null
                        ? "No answer arrived, so it is unknown what became of this request."
                        : surprise(answer) + consequence(planned, movement);
        };
    }

    private static String decline(PlannedRequest planned, List<RecordedTransfer> transfers) {
        return transfers.stream()
                .map(RecordedTransfer::availableWhenDeclined)
                .filter(Objects::nonNull)
                .findFirst()
                .map(available -> "Only %s was available for this %s transfer."
                        .formatted(Money.of(available), Money.of(planned.amount())))
                .orElse("LedgerX declined this transfer, but the ledger has no record of it.");
    }

    private static String refusal(Probe probe) {
        return switch (probe) {
            case FOREIGN_WALLET -> "The wallet belongs to another user, so LedgerX answered as if it did not exist.";
            case NO_TOKEN -> "The request did not prove who sent it, so it was turned away.";
            case FORGED_TOKEN ->
                "The token claimed to belong to the owner of the wallet, but its signature did not match.";
        };
    }

    private static String crash(int entriesWritten) {
        return "The transfer crashed after %s."
                .formatted(
                        entriesWritten == 1
                                ? "1 ledger entry was written"
                                : entriesWritten + " ledger entries were written");
    }

    private static String surprise(Answer answer) {
        return "LedgerX answered with HTTP status %d%s, which is not a correct answer to this request."
                .formatted(answer.status(), answer.code() == null ? "" : " (" + answer.code() + ")");
    }

    /** Mentions that nothing moved only where something could have moved. */
    private static String consequence(PlannedRequest planned, String movement) {
        if (!movement.isEmpty()) {
            return contradiction(movement);
        }
        return planned.action() == Action.TRANSFER ? " Nothing moved." : "";
    }

    private static String contradiction(String movement) {
        return " Still, " + movement + ".";
    }

    private static String movement(List<RecordedTransfer> transfers) {
        return transfers.stream()
                .filter(transfer -> !transfer.entries().isEmpty())
                .map(transfer -> "%s moved from %s to %s"
                        .formatted(
                                Money.of(transfer.transferred()),
                                accounts(transfer, Direction.DEBIT),
                                accounts(transfer, Direction.CREDIT)))
                .collect(Collectors.joining(" and "));
    }

    private static String accounts(RecordedTransfer transfer, Direction direction) {
        return transfer.entries().stream()
                .filter(entry -> entry.direction() == direction)
                .map(entry -> entry.account().name())
                .collect(Collectors.joining(" and "));
    }
}
