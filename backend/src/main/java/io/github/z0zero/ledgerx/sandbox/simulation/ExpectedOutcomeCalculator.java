package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.BLOCKED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.COMPLETED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.DECLINED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.REJECTED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.REPLAYED;
import static io.github.z0zero.ledgerx.sandbox.simulation.Outcome.ROLLED_BACK;

import java.util.Map;

/** Predicts how a run of a correct LedgerX ends, as far as the settings determine it. */
final class ExpectedOutcomeCalculator {

    private static final String STARTING_BALANCE = "Based on the starting balance.";
    private static final String SHARED_KEY = "Based on the starting balance and the shared key.";
    private static final String CRASH = "Based on the starting balance and the simulated crash.";
    private static final String OWNERSHIP = "Based on who owns the wallet.";
    private static final String ORDER_OF_EXECUTION = "Depends on the order in which the transfers run.";
    private static final String DETECTION = " Reconciliation has to detect the simulated tampering.";

    private ExpectedOutcomeCalculator() {}

    /** @param requestCount all requests of the plan, including retries */
    static ExpectedOutcome calculate(ScenarioId scenario, SimulationConfig config, int requestCount) {
        long balance = config.startingBalance();
        long amount = config.amount();
        return switch (scenario) {
            case NORMAL_TRANSFER, INSUFFICIENT_BALANCE, CONCURRENT_TRANSFERS ->
                independentTransfers(balance, amount, requestCount);
            case DUPLICATE_REQUESTS ->
                switch (config.idempotency()) {
                    case UNIQUE_KEYS -> independentTransfers(balance, amount, requestCount);
                    case SHARED_KEY -> firstTransferOnly(balance, amount, REPLAYED, requestCount - 1);
                    case SHARED_KEY_CHANGED_AMOUNT -> firstTransferOnly(balance, amount, REJECTED, requestCount - 1);
                };
            case FAILED_TRANSACTION -> crash(balance, amount, requestCount - 1);
            case UNAUTHORIZED_ACCESS -> determined(OWNERSHIP, Map.of(BLOCKED, requestCount), balance, 0);
            case LEDGER_RECONCILIATION -> {
                ExpectedOutcome transfers = transfersInBothDirections(balance, amount, requestCount);
                yield config.falsifiesABalance() ? transfers.andThen(DETECTION) : transfers;
            }
        };
    }

    private static ExpectedOutcome independentTransfers(long balance, long amount, int count) {
        int completed = (int) Math.min(count, balance / amount);
        return transferred(
                STARTING_BALANCE,
                Map.of(COMPLETED, completed, DECLINED, count - completed),
                balance,
                completed * amount);
    }

    private static ExpectedOutcome firstTransferOnly(long balance, long amount, Outcome others, int count) {
        return balance >= amount
                ? transferred(SHARED_KEY, Map.of(COMPLETED, 1, others, count), balance, amount)
                : transferred(SHARED_KEY, Map.of(DECLINED, 1, others, count), balance, 0);
    }

    /** Without enough money the transfer is declined before it reaches the crash, and the retry only repeats that answer. */
    private static ExpectedOutcome crash(long balance, long amount, int retries) {
        return balance >= amount
                ? transferred(CRASH, Map.of(ROLLED_BACK, 1, COMPLETED, retries), balance, retries * amount)
                : transferred(STARTING_BALANCE, Map.of(DECLINED, 1, REPLAYED, retries), balance, 0);
    }

    /**
     * Certain in two cases only: the money suffices even if all transfers out of a wallet run before any comes in, or it does
     * not suffice for a single one. In between, a transfer may or may not find the money that another one brings.
     */
    private static ExpectedOutcome transfersInBothDirections(long balance, long amount, int count) {
        int backward = count / 2;
        int forward = count - backward;
        if (forward * amount <= balance) {
            long moved = (forward - backward) * amount;
            return determined(STARTING_BALANCE, Map.of(COMPLETED, count), balance - moved, balance + moved);
        }
        if (amount > balance) {
            return determined(STARTING_BALANCE, Map.of(DECLINED, count), balance, balance);
        }
        return new ExpectedOutcome(false, ORDER_OF_EXECUTION, null, null);
    }

    private static ExpectedOutcome transferred(String basis, Map<Outcome, Integer> counts, long balance, long total) {
        return determined(basis, counts, balance - total, total);
    }

    private static ExpectedOutcome determined(
            String basis, Map<Outcome, Integer> counts, long source, long destination) {
        return new ExpectedOutcome(true, basis, OutcomeCounts.of(counts), new FinalBalances(source, destination));
    }
}
