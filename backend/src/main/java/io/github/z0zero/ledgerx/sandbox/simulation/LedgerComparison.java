package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.Direction;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Predicate;

/** Compares an answer with what its request really left in the ledger. */
final class LedgerComparison {

    private LedgerComparison() {}

    /**
     * Whether the ledger tells another story. A completed transfer has to move the requested amount between the requested
     * wallets, only a wallet without enough money may be declined, and both answers have to describe the transaction
     * correctly. Everything else has to leave nothing behind. An unexpected error promises nothing and is counted on its own.
     *
     * @param recorded what the request left in the ledger
     */
    static boolean contradicts(
            Exchange exchange,
            Outcome outcome,
            List<RecordedTransfer> recorded,
            UUID sourceWallet,
            UUID destinationWallet) {
        PlannedRequest planned = exchange.planned();
        return switch (outcome) {
            case COMPLETED ->
                !isConfirmed(exchange.answer(), recorded, transfer -> switch (planned.direction()) {
                    case SOURCE_TO_DESTINATION -> hasMoved(transfer, planned.amount(), sourceWallet, destinationWallet);
                    case DESTINATION_TO_SOURCE -> hasMoved(transfer, planned.amount(), destinationWallet, sourceWallet);
                    case null -> false;
                });
            case DECLINED ->
                !isConfirmed(exchange.answer(), recorded, transfer -> wasTooExpensive(transfer, planned.amount()));
            case REPLAYED, REJECTED, BLOCKED, ROLLED_BACK -> !recorded.isEmpty();
            case ERROR -> false;
        };
    }

    private static boolean isConfirmed(
            Answer answer, List<RecordedTransfer> recorded, Predicate<RecordedTransfer> decision) {
        return recorded.size() == 1 && isDescribedBy(answer, recorded.getFirst()) && decision.test(recorded.getFirst());
    }

    private static boolean isDescribedBy(Answer answer, RecordedTransfer transfer) {
        return transfer.id().equals(answer.transactionId())
                && Objects.equals(transfer.amount(), answer.amount())
                && Objects.equals(transfer.availableWhenDeclined(), answer.available())
                && transfer.entries().equals(answer.entries());
    }

    private static boolean hasMoved(RecordedTransfer transfer, long amount, UUID debited, UUID credited) {
        return transfer.entries().size() == 2
                && hasEntry(transfer, Direction.DEBIT, amount, debited)
                && hasEntry(transfer, Direction.CREDIT, amount, credited);
    }

    private static boolean hasEntry(RecordedTransfer transfer, Direction side, long amount, UUID wallet) {
        return transfer.entries().stream()
                .anyMatch(entry -> entry.direction() == side
                        && entry.amount() == amount
                        && entry.account().id().equals(wallet));
    }

    private static boolean wasTooExpensive(RecordedTransfer transfer, long amount) {
        return transfer.entries().isEmpty()
                && transfer.amount() == amount
                && transfer.availableWhenDeclined() != null
                && transfer.availableWhenDeclined() < amount;
    }
}
