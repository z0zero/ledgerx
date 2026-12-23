package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.Direction;
import io.github.z0zero.ledgerx.ledger.LedgerEntry;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedRequest.Action;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * One request of a run: what was sent, what came back and what it changed.
 *
 * @param sequence position in the plan, not the order of execution
 * @param reason why no money moved in a few words, null if it did
 * @param explanation what happened in a sentence
 * @param amount the requested amount, null for a request that only reads
 * @param available balance of the debited wallet at the moment of the decision, null if none was made
 * @param transferred what the ledger says was taken from a wallet, null if no answer arrived
 * @param startedOffsetMs measured by the client, like the duration, from the release of the first request
 * @param decidedOffsetMs when the ledger decided, null if this request left no transaction behind
 * @param entries found by the id of the request, no matter how it ended
 */
record SimulatedRequest(
        int sequence,
        Action action,
        @Nullable TransferDirection direction,
        String description,
        Outcome outcome,
        @Nullable String reason,
        String explanation,
        @Nullable Long amount,
        @Nullable Long available,
        @Nullable Long transferred,
        double startedOffsetMs,
        double durationMs,
        @Nullable Double decidedOffsetMs,
        @Nullable Integer httpStatus,
        @Nullable String requestId,
        @Nullable String idempotencyKey,
        @Nullable UUID transactionId,
        List<LedgerEntry> entries,
        SentRequest request,
        @Nullable ReceivedResponse response) {

    /**
     * @param transfers what this request left in the ledger
     * @param releasedAt when the first request of the run was released
     */
    static SimulatedRequest of(
            Exchange exchange, Outcome outcome, List<RecordedTransfer> transfers, Instant releasedAt) {
        PlannedRequest planned = exchange.planned();
        Answer answer = exchange.answer();
        return new SimulatedRequest(
                planned.sequence(),
                planned.action(),
                planned.direction(),
                planned.description(),
                outcome,
                Explanations.reason(outcome, exchange),
                Explanations.explain(outcome, exchange, transfers),
                planned.amount(),
                transfers.stream()
                        .map(RecordedTransfer::available)
                        .filter(Objects::nonNull)
                        .findFirst()
                        .orElse(null),
                answer == null
                        ? null
                        : transfers.stream()
                                .mapToLong(RecordedTransfer::transferred)
                                .sum(),
                Milliseconds.of(exchange.interval().start()),
                Milliseconds.of(exchange.interval().duration()),
                transfers.stream()
                        .map(transfer -> Milliseconds.of(Duration.between(releasedAt, transfer.decidedAt())
                                .toNanos()))
                        .findFirst()
                        .orElse(null),
                answer == null ? null : answer.status(),
                exchange.requestId(),
                exchange.idempotencyKey(),
                answer == null ? null : answer.transactionId(),
                transfers.stream()
                        .flatMap(transfer -> transfer.entries().stream())
                        .toList(),
                exchange.request(),
                answer == null ? null : answer.response());
    }

    /**
     * Whether the ledger tells another story than the answer. A completed transfer has to move the requested amount between the
     * requested wallets, everything else has to leave no entries, and only a wallet without enough money may be declined. An
     * unexpected error promises nothing and is counted on its own.
     */
    boolean contradictsLedger(UUID sourceWallet, UUID destinationWallet) {
        return switch (outcome) {
            case COMPLETED ->
                switch (direction) {
                    case SOURCE_TO_DESTINATION -> !movedBetween(sourceWallet, destinationWallet);
                    case DESTINATION_TO_SOURCE -> !movedBetween(destinationWallet, sourceWallet);
                    case null -> true;
                };
            case DECLINED -> !entries.isEmpty() || available == null || available >= amount;
            case REPLAYED, REJECTED, BLOCKED, ROLLED_BACK -> !entries.isEmpty();
            case ERROR -> false;
        };
    }

    private boolean movedBetween(UUID debited, UUID credited) {
        return entries.size() == 2 && hasEntry(Direction.DEBIT, debited) && hasEntry(Direction.CREDIT, credited);
    }

    private boolean hasEntry(Direction side, UUID wallet) {
        return entries.stream()
                .anyMatch(entry -> entry.direction() == side
                        && entry.account().id().equals(wallet)
                        && Objects.equals(entry.amount(), amount));
    }
}
