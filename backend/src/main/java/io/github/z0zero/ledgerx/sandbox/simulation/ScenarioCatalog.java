package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.Scenario.Limits;
import io.github.z0zero.ledgerx.sandbox.simulation.Scenario.Options;
import io.github.z0zero.ledgerx.sandbox.simulation.Scenario.Range;
import java.util.List;
import java.util.stream.Stream;

/** Describes every scenario with its defaults and its limits. */
final class ScenarioCatalog {

    static final long MAX_AMOUNT = 1_000_000_000;

    private static final Range BALANCE = new Range(0, MAX_AMOUNT);
    private static final Range AMOUNT = new Range(1, MAX_AMOUNT);
    private static final Range REQUESTS = new Range(2, 50);

    /** Nobody can steal from an empty wallet, so its unchanged balance would prove nothing. */
    private static final Range BALANCE_WORTH_STEALING = new Range(1, MAX_AMOUNT);

    private static final Options NO_OPTIONS = new Options(List.of(), List.of(), false);

    private ScenarioCatalog() {}

    static List<Scenario> all() {
        return Stream.of(ScenarioId.values()).map(ScenarioCatalog::get).toList();
    }

    static Scenario get(ScenarioId id) {
        return switch (id) {
            case CONCURRENT_TRANSFERS ->
                new Scenario(
                        id,
                        "Concurrent transfers",
                        "What happens when two transfers compete for the same balance?",
                        new SimulationConfig(100_000L, 80_000L, 2, IdempotencyMode.UNIQUE_KEYS, null, null, null),
                        new Limits(BALANCE, AMOUNT, REQUESTS, null),
                        NO_OPTIONS);
            case NORMAL_TRANSFER ->
                new Scenario(
                        id,
                        "Normal transfer",
                        "What happens when a wallet has enough funds?",
                        new SimulationConfig(100_000L, 25_000L, null, null, null, null, null),
                        new Limits(BALANCE, AMOUNT, null, null),
                        NO_OPTIONS);
            case INSUFFICIENT_BALANCE ->
                new Scenario(
                        id,
                        "Insufficient balance",
                        "What happens when a wallet tries to spend more than it has?",
                        new SimulationConfig(50_000L, 80_000L, null, null, null, null, null),
                        new Limits(BALANCE, AMOUNT, null, null),
                        NO_OPTIONS);
            case DUPLICATE_REQUESTS ->
                new Scenario(
                        id,
                        "Duplicate requests",
                        "What happens when the same payment is sent more than once?",
                        new SimulationConfig(100_000L, 25_000L, 5, IdempotencyMode.SHARED_KEY, null, null, null),
                        new Limits(BALANCE, AMOUNT, REQUESTS, null),
                        new Options(List.of(IdempotencyMode.values()), List.of(), false));
            case FAILED_TRANSACTION ->
                new Scenario(
                        id,
                        "Failed transaction",
                        "What happens when a transfer crashes halfway?",
                        new SimulationConfig(100_000L, 40_000L, null, null, Stage.AFTER_DEBIT, false, null),
                        new Limits(BALANCE, AMOUNT, null, null),
                        new Options(List.of(), List.of(Stage.values()), true));
            case UNAUTHORIZED_ACCESS ->
                new Scenario(
                        id,
                        "Unauthorized access",
                        "What happens when someone reaches for another user's wallet?",
                        new SimulationConfig(100_000L, 50_000L, null, null, null, null, null),
                        new Limits(BALANCE_WORTH_STEALING, AMOUNT, null, null),
                        NO_OPTIONS);
            case LEDGER_RECONCILIATION ->
                new Scenario(
                        id,
                        "Ledger reconciliation",
                        "Do balances still match the books after heavy traffic?",
                        new SimulationConfig(100_000L, 5_000L, 20, null, null, null, 0L),
                        new Limits(BALANCE, AMOUNT, REQUESTS, BALANCE),
                        NO_OPTIONS);
        };
    }
}
