package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.TransferDirection.DESTINATION_TO_SOURCE;
import static io.github.z0zero.ledgerx.sandbox.simulation.TransferDirection.SOURCE_TO_DESTINATION;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedRequest.Action;
import java.util.List;
import java.util.function.IntFunction;
import java.util.stream.IntStream;
import java.util.stream.Stream;

/** Decides which requests a scenario sends and which of them compete with each other. */
final class RequestPlanner {

    private static final long ALTERATION = 1_000;

    private RequestPlanner() {}

    static List<Phase> plan(ScenarioId scenario, SimulationConfig config) {
        long amount = config.amount();
        return switch (scenario) {
            case NORMAL_TRANSFER, INSUFFICIENT_BALANCE -> List.of(alone(transfer(1, amount)));
            case CONCURRENT_TRANSFERS ->
                List.of(together(1, config.requestCount(), sequence -> transfer(sequence, amount)));
            case DUPLICATE_REQUESTS -> duplicates(config.idempotency(), config.requestCount(), amount);
            case FAILED_TRANSACTION -> crash(config.faultStage(), config.retryAfterFailure(), amount);
            case UNAUTHORIZED_ACCESS -> attempts(amount);
            case LEDGER_RECONCILIATION ->
                List.of(together(
                        1, config.requestCount(), sequence -> transferInAlternatingDirection(sequence, amount)));
        };
    }

    private static List<Phase> duplicates(IdempotencyMode mode, int count, long amount) {
        return switch (mode) {
            case UNIQUE_KEYS -> List.of(together(1, count, sequence -> transfer(sequence, amount)));
            case SHARED_KEY -> List.of(together(1, count, sequence -> repeat(sequence, 1, "Transfer", amount)));
            // The original goes first. In a race with the others, nobody could tell which amount wins the key.
            case SHARED_KEY_CHANGED_AMOUNT ->
                List.of(
                        alone(transfer(1, amount)),
                        together(2, count, sequence -> repeat(sequence, 1, "Altered retry", altered(amount))));
        };
    }

    private static long altered(long amount) {
        return amount + ALTERATION <= ScenarioCatalog.MAX_AMOUNT ? amount + ALTERATION : amount - ALTERATION;
    }

    private static List<Phase> crash(Stage stage, boolean retry, long amount) {
        Phase crash = alone(
                new PlannedRequest(1, Action.TRANSFER, SOURCE_TO_DESTINATION, "Transfer", amount, 1, stage, null));
        Phase recovery = alone(repeat(2, 1, "Retry with the same key", amount));
        return retry ? List.of(crash, recovery) : List.of(crash);
    }

    private static List<Phase> attempts(long amount) {
        return Stream.of(
                        attemptToRead(1, Action.READ_WALLET, "Read wallet"),
                        attemptToRead(2, Action.READ_HISTORY, "Read history"),
                        attemptToTransfer(3, "Transfer out", amount, Probe.FOREIGN_WALLET),
                        attemptToTransfer(4, "Transfer without a token", amount, Probe.NO_TOKEN),
                        attemptToTransfer(5, "Transfer with a forged token", amount, Probe.FORGED_TOKEN))
                .map(RequestPlanner::alone)
                .toList();
    }

    private static PlannedRequest attemptToRead(int sequence, Action action, String description) {
        return new PlannedRequest(sequence, action, null, description, null, null, null, Probe.FOREIGN_WALLET);
    }

    private static PlannedRequest attemptToTransfer(int sequence, String description, long amount, Probe probe) {
        return new PlannedRequest(
                sequence, Action.TRANSFER, SOURCE_TO_DESTINATION, description, amount, sequence, null, probe);
    }

    /** A payment of its own. */
    private static PlannedRequest transfer(int sequence, long amount) {
        return transfer(sequence, SOURCE_TO_DESTINATION, sequence, "Transfer", amount);
    }

    /** Uses the key of an earlier request. */
    private static PlannedRequest repeat(int sequence, int original, String description, long amount) {
        return transfer(sequence, SOURCE_TO_DESTINATION, original, description, amount);
    }

    /** Neighbours want the same two locks in opposite order, the classic way to run into a deadlock. */
    private static PlannedRequest transferInAlternatingDirection(int sequence, long amount) {
        TransferDirection direction = sequence % 2 == 1 ? SOURCE_TO_DESTINATION : DESTINATION_TO_SOURCE;
        return transfer(sequence, direction, sequence, "Transfer", amount);
    }

    private static PlannedRequest transfer(
            int sequence, TransferDirection direction, int keyNumber, String description, long amount) {
        return new PlannedRequest(sequence, Action.TRANSFER, direction, description, amount, keyNumber, null, null);
    }

    private static Phase alone(PlannedRequest request) {
        return new Phase(List.of(request));
    }

    private static Phase together(int first, int last, IntFunction<PlannedRequest> request) {
        return new Phase(IntStream.rangeClosed(first, last).mapToObj(request).toList());
    }
}
