package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.AccountKind;
import io.github.z0zero.ledgerx.ledger.AccountRef;
import io.github.z0zero.ledgerx.ledger.Direction;
import io.github.z0zero.ledgerx.ledger.LedgerEntry;
import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedRequest.Action;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.RunWallet;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import tools.jackson.databind.json.JsonMapper;

/** Building blocks for tests of the logic that needs neither a server nor a database. */
final class Samples {

    static final JsonMapper JSON = JsonMapper.shared();
    static final Instant RELEASED_AT = Instant.parse("2026-01-01T10:00:00Z");

    static final AccountRef WALLET_A = wallet("Wallet A");
    static final AccountRef WALLET_B = wallet("Wallet B");

    private Samples() {}

    static SimulationPlan plan(ScenarioId scenario) {
        return plan(scenario, ScenarioCatalog.get(scenario).defaults());
    }

    static SimulationPlan plan(ScenarioId scenario, SimulationConfig config) {
        return SimulationPlan.of(ScenarioCatalog.get(scenario), config);
    }

    static SimulationConfig config(long startingBalance, long amount) {
        return new SimulationConfig(startingBalance, amount, null, null, null, null, null);
    }

    static SimulationConfig config(long startingBalance, long amount, int requestCount) {
        return new SimulationConfig(startingBalance, amount, requestCount, null, null, null, null);
    }

    static SimulationConfig duplicates(long startingBalance, long amount, int requestCount, IdempotencyMode mode) {
        return new SimulationConfig(startingBalance, amount, requestCount, mode, null, null, null);
    }

    static SimulationConfig tampered(long startingBalance, long amount, int requestCount, long driftAmount) {
        return new SimulationConfig(startingBalance, amount, requestCount, null, null, null, driftAmount);
    }

    static SimulationConfig crash(long startingBalance, long amount, Stage stage, boolean retry) {
        return new SimulationConfig(startingBalance, amount, null, null, stage, retry, null);
    }

    /** A run of the plan with funded wallets. The owner of the source wallet is a different person only if the plan says so. */
    static StartedRun started(SimulationPlan plan) {
        return new StartedRun(
                UUID.randomUUID(),
                7,
                plan,
                RELEASED_AT.minusMillis(50),
                RunWallet.of(plan.source(), WALLET_A.id(), plan.source().balance()),
                RunWallet.of(
                        plan.destination(), WALLET_B.id(), plan.destination().balance()),
                UUID.randomUUID(),
                List.of(UUID.randomUUID()));
    }

    static PlannedRequest transfer(int sequence, int keyNumber) {
        return new PlannedRequest(
                sequence,
                Action.TRANSFER,
                TransferDirection.SOURCE_TO_DESTINATION,
                "Transfer",
                80_000L,
                keyNumber,
                null,
                null);
    }

    static PlannedRequest crashingTransfer(Stage stage) {
        return new PlannedRequest(
                1, Action.TRANSFER, TransferDirection.SOURCE_TO_DESTINATION, "Transfer", 80_000L, 1, stage, null);
    }

    static PlannedRequest attempt(Action action, Probe probe) {
        return new PlannedRequest(
                1, action, null, "Attempt", action == Action.TRANSFER ? 80_000L : null, 1, null, probe);
    }

    static Exchange answered(PlannedRequest planned, int status, String body, HttpHeader... headers) {
        return answered(planned, new Interval(0, 1), status, body, headers);
    }

    static Exchange answered(
            PlannedRequest planned, Interval interval, int status, String body, HttpHeader... headers) {
        List<HttpHeader> all = new ArrayList<>(List.of(headers));
        all.add(new HttpHeader(HttpHeader.REQUEST_ID, requestIdOf(planned)));
        return new Exchange(planned, sent(planned), Answer.of(new ReceivedResponse(status, all, body), JSON), interval);
    }

    /** The answer of a LedgerX that tells the truth about this transfer. */
    static Exchange answeredTruthfully(PlannedRequest planned, Interval interval, RecordedTransfer transfer) {
        boolean declined = transfer.availableWhenDeclined() != null;
        Map<String, Object> body = declined
                ? Map.of(
                        "code", "INSUFFICIENT_FUNDS",
                        "transactionId", transfer.id(),
                        "requested", transfer.amount(),
                        "available", transfer.availableWhenDeclined())
                : Map.of("id", transfer.id(), "amount", transfer.amount(), "entries", transfer.entries());
        return answered(planned, interval, declined ? 422 : 201, JSON.writeValueAsString(body));
    }

    static Exchange unanswered(PlannedRequest planned) {
        return new Exchange(planned, sent(planned), null, new Interval(0, 1));
    }

    static String requestIdOf(PlannedRequest planned) {
        return "req_" + planned.sequence();
    }

    private static SentRequest sent(PlannedRequest planned) {
        return new SentRequest(
                "POST",
                "/api/v1/transfers",
                List.of(new HttpHeader(HttpHeader.IDEMPOTENCY_KEY, "key-" + planned.keyNumber())),
                "{}");
    }

    /** A transfer from Wallet A to Wallet B, one millisecond after the release for every step in the sequence. */
    static RecordedTransfer posted(PlannedRequest planned, long amount, long balanceBefore) {
        return new RecordedTransfer(
                UUID.randomUUID(),
                requestIdOf(planned),
                RELEASED_AT.plusMillis(planned.sequence()),
                amount,
                null,
                List.of(
                        new LedgerEntry(1, WALLET_A, Direction.DEBIT, amount, balanceBefore, balanceBefore - amount),
                        new LedgerEntry(2, WALLET_B, Direction.CREDIT, amount, 0, amount)));
    }

    static RecordedTransfer declined(PlannedRequest planned, long available) {
        return new RecordedTransfer(
                UUID.randomUUID(),
                requestIdOf(planned),
                RELEASED_AT.plusMillis(planned.sequence()),
                planned.amount(),
                available,
                List.of());
    }

    static LedgerEntry entry(int id) {
        return new LedgerEntry(id, WALLET_A, Direction.DEBIT, 1, 1, 0);
    }

    private static AccountRef wallet(String name) {
        return new AccountRef(UUID.randomUUID(), name, AccountKind.WALLET);
    }
}
