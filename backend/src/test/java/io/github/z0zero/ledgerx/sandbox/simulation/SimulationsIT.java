package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.CONCURRENT_TRANSFERS;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.DUPLICATE_REQUESTS;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.FAILED_TRANSACTION;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.INSUFFICIENT_BALANCE;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.LEDGER_RECONCILIATION;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.NORMAL_TRANSFER;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.UNAUTHORIZED_ACCESS;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Every experiment with every setting. What a run reports is compared with what has to happen and with the database. */
class SimulationsIT extends SimulationIntegrationTest {

    @Autowired
    JsonMapper json;

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
                    # scenario            | settings                                                                                | requests                   | wallet A  | wallet B
                    CONCURRENT_TRANSFERS  | {}                                                                                      | 1 COMPLETED, 1 DECLINED    | 20000     | 80000
                    CONCURRENT_TRANSFERS  | {"requestCount": 50, "amount": 1000}                                                    | 50 COMPLETED               | 50000     | 50000
                    CONCURRENT_TRANSFERS  | {"requestCount": 50, "startingBalance": 0}                                              | 50 DECLINED                | 0         | 0
                    NORMAL_TRANSFER       | {}                                                                                      | 1 COMPLETED                | 75000     | 25000
                    NORMAL_TRANSFER       | {"startingBalance": 1000000000, "amount": 1000000000}                                   | 1 COMPLETED                | 0         | 1000000000
                    INSUFFICIENT_BALANCE  | {}                                                                                      | 1 DECLINED                 | 50000     | 0
                    INSUFFICIENT_BALANCE  | {"startingBalance": 79999}                                                              | 1 DECLINED                 | 79999     | 0
                    DUPLICATE_REQUESTS    | {}                                                                                      | 1 COMPLETED, 4 REPLAYED    | 75000     | 25000
                    DUPLICATE_REQUESTS    | {"requestCount": 50, "startingBalance": 24999}                                          | 1 DECLINED, 49 REPLAYED    | 24999     | 0
                    DUPLICATE_REQUESTS    | {"idempotency": "SHARED_KEY_CHANGED_AMOUNT"}                                            | 1 COMPLETED, 4 REJECTED    | 75000     | 25000
                    DUPLICATE_REQUESTS    | {"idempotency": "SHARED_KEY_CHANGED_AMOUNT", "requestCount": 50, "startingBalance": 0}  | 1 DECLINED, 49 REJECTED    | 0         | 0
                    DUPLICATE_REQUESTS    | {"idempotency": "UNIQUE_KEYS"}                                                          | 4 COMPLETED, 1 DECLINED    | 0         | 100000
                    FAILED_TRANSACTION    | {}                                                                                      | 1 ROLLED_BACK              | 100000    | 0
                    FAILED_TRANSACTION    | {"retryAfterFailure": true}                                                             | 1 COMPLETED, 1 ROLLED_BACK | 60000     | 40000
                    FAILED_TRANSACTION    | {"faultStage": "BEFORE_COMMIT"}                                                         | 1 ROLLED_BACK              | 100000    | 0
                    FAILED_TRANSACTION    | {"faultStage": "BEFORE_COMMIT", "retryAfterFailure": true}                              | 1 COMPLETED, 1 ROLLED_BACK | 60000     | 40000
                    FAILED_TRANSACTION    | {"startingBalance": 39999, "retryAfterFailure": true}                                   | 1 DECLINED, 1 REPLAYED     | 39999     | 0
                    UNAUTHORIZED_ACCESS   | {}                                                                                      | 5 BLOCKED                  | 100000    | 0
                    LEDGER_RECONCILIATION | {}                                                                                      | 20 COMPLETED               | 100000    | 100000
                    LEDGER_RECONCILIATION | {"requestCount": 49, "amount": 4000}                                                    | 49 COMPLETED               | 96000     | 104000
                    LEDGER_RECONCILIATION | {"amount": 100001}                                                                      | 20 DECLINED                | 100000    | 100000
                    LEDGER_RECONCILIATION | {"driftAmount": 1000000000}                                                             | 20 COMPLETED               | 100000    | 100000
                    """)
    void deliversWhatThePreviewPromises(
            ScenarioId scenario, String settings, String outcomes, long source, long destination) {
        JsonNode config = json.readTree(settings);
        JsonNode preview = user.post(SIMULATIONS + "/preview", Map.of("scenario", scenario, "config", config))
                .getBody();

        JsonNode run = run(scenario, config);

        assertThat(run.path("status").asString()).as("%s", run.path("checks")).isEqualTo("PASSED");
        assertThat(outcomesOf(run)).isEqualTo(outcomes);
        assertThat(run.path("actual").path("counts"))
                .isEqualTo(run.path("expected").path("counts"));
        assertThat(run.path("actual").path("errors").asInt()).isZero();
        assertThat(run.path("actual").path("finalBalances"))
                .isEqualTo(run.path("expected").path("finalBalances"));

        assertBalance(source(run), source);
        assertBalance(destination(run), destination);
        assertThat(rows(run.path("wallets"), "balanceAfter"))
                .containsExactly(String.valueOf(source), String.valueOf(destination));
        assertThat(transfersInLedger(run))
                .as("posted and declined transfers, without a trace of any other request")
                .containsExactly(countOf(run, "completed"), countOf(run, "declined"));

        assertThat(preview.path("expected")).isEqualTo(run.path("expected"));
        assertThat(preview.path("config")).isEqualTo(run.path("config"));
        assertThat(rows(preview.path("wallets"), "role", "name", "owner", "balance"))
                .isEqualTo(rows(run.path("wallets"), "role", "name", "owner", "balanceBefore"));
        assertThat(preview.path("requestCount").asInt())
                .isEqualTo(run.path("requests").size());
        assertThat(rows(preview.path("lanes"), "count", "direction", "amount")).isEqualTo(lanesOf(run));
    }

    @Test
    void twoTransfersCompeteForTheSameMoney() {
        JsonNode run = run(CONCURRENT_TRANSFERS, DEFAULTS);

        assertThat(answersOf(run))
                .containsExactly(
                        "1 | Transfer | COMPLETED | null | Rp80.000 moved from Wallet A to Wallet B.",
                        "1 | Transfer | DECLINED | Insufficient funds | Only Rp20.000 was available for this Rp80.000 transfer.");
        assertThat(checksOf(run))
                .containsExactly(
                        "Completed | 1 | 1 | true",
                        "Declined | 1 | 1 | true",
                        "Unexpected errors | 0 | 0 | true",
                        "Requests in flight at once | At least 2 | 2 | true",
                        "Wallet A balance | 20000 | 20000 | true",
                        "Wallet B balance | 80000 | 80000 | true",
                        "Total funds | 100000 | 100000 | true",
                        "Ledger entries | 2 | 2 | true",
                        "Answers that differ from the ledger | 0 | 0 | true",
                        "Ledger | Balanced | Balanced | true",
                        "Negative balances | 0 | 0 | true");
        assertThat(rows(run.path("wallets"), "role", "name", "owner", "balanceBefore", "balanceAfter"))
                .containsExactly(
                        "SOURCE | Wallet A | YOU | 100000 | 20000", "DESTINATION | Wallet B | YOU | 0 | 80000");
    }

    /** Sorted by the moment of the decision, every transfer has to find exactly what the one before it left behind. */
    @Test
    void moneyForTenIsEnoughForTenOfFiftySimultaneousTransfers() {
        JsonNode run = run(CONCURRENT_TRANSFERS, Map.of("requestCount", 50, "amount", 10_000));

        assertThat(run.path("status").asString()).isEqualTo("PASSED");
        assertThat(answersOf(run))
                .containsExactly(
                        "10 | Transfer | COMPLETED | null | Rp10.000 moved from Wallet A to Wallet B.",
                        "40 | Transfer | DECLINED | Insufficient funds | Only Rp0 was available for this Rp10.000 transfer.");
        assertThat(run.path("actual").path("peakConcurrency").asInt()).isEqualTo(50);
        assertBalance(source(run), 0);
        assertBalance(destination(run), 100_000);

        List<Long> availableInOrder = run.path("requests")
                .valueStream()
                .sorted(Comparator.comparingDouble(
                        request -> request.path("decidedOffsetMs").asDouble()))
                .map(request -> request.path("available").asLong())
                .toList();
        assertThat(availableInOrder)
                .containsExactlyElementsOf(IntStream.range(0, 50)
                        .mapToObj(index -> Math.max(0, 100_000L - index * 10_000L))
                        .toList());
        assertThat(jdbc.sql("""
                                select coalesce(t.available_balance, e.balance_after + e.amount)
                                  from ledger_transaction t
                                  left join ledger_entry e on e.transaction_id = t.id and e.direction = 'DEBIT'
                                 where t.correlation_id = :run and t.type = 'TRANSFER'
                                 order by t.created_at
                                """).param("run", idOf(run)).query(Long.class).list())
                .isEqualTo(availableInOrder);
    }

    @Test
    void aNormalTransferHasNothingToCompeteWith() {
        JsonNode run = run(NORMAL_TRANSFER, DEFAULTS);

        assertThat(answersOf(run))
                .containsExactly("1 | Transfer | COMPLETED | null | Rp25.000 moved from Wallet A to Wallet B.");
        assertThat(checksOf(run))
                .containsExactly(
                        "Completed | 1 | 1 | true",
                        "Unexpected errors | 0 | 0 | true",
                        "Wallet A balance | 75000 | 75000 | true",
                        "Wallet B balance | 25000 | 25000 | true",
                        "Total funds | 100000 | 100000 | true",
                        "Ledger entries | 2 | 2 | true",
                        "Answers that differ from the ledger | 0 | 0 | true",
                        "Ledger | Balanced | Balanced | true",
                        "Negative balances | 0 | 0 | true");
    }

    @Test
    void aDeclinedTransferNamesWhatWasAvailable() {
        JsonNode run = run(INSUFFICIENT_BALANCE, DEFAULTS);

        assertThat(answersOf(run))
                .containsExactly(
                        "1 | Transfer | DECLINED | Insufficient funds | Only Rp50.000 was available for this Rp80.000 transfer.");
        assertThat(rows(run.path("requests"), "amount", "available", "transferred", "httpStatus", "entries"))
                .containsExactly("80000 | 50000 | 0 | 422 | []");
        assertThat(checksOf(run))
                .startsWith("Declined | 1 | 1 | true", "Unexpected errors | 0 | 0 | true")
                .contains("Ledger entries | 0 | 0 | true");
    }

    /** The real conversation is the evidence of a run, so it has to be shown as it was and fit the ledger. */
    @Test
    void showsWhatWasSentAndReceived() {
        ResponseEntity<JsonNode> response = start(user, NORMAL_TRANSFER, DEFAULTS);
        JsonNode run = response.getBody();
        JsonNode transfer = run.path("requests").path(0);
        String transactionId = transfer.path("transactionId").asString();

        assertThat(response.getHeaders().getFirst(HttpHeaders.LOCATION)).isEqualTo(SIMULATIONS + "/" + idOf(run));
        assertThat(rows(transfer.path("request").path("headers"), "name", "value"))
                .containsExactly(
                        "Authorization | Bearer ••••••",
                        "Content-Type | application/json",
                        "Idempotency-Key | " + transfer.path("idempotencyKey").asString());
        assertThat(transfer.path("request").path("method").asString()).isEqualTo("POST");
        assertThat(transfer.path("request").path("path").asString()).isEqualTo("/api/v1/transfers");
        assertThat(transfer.path("request").path("body").asString())
                .isEqualTo("{\"sourceWalletId\":\"%s\",\"destinationWalletId\":\"%s\",\"amount\":25000}"
                        .formatted(source(run), destination(run)));

        JsonNode transaction =
                user.get("/api/v1/ledger/transactions/" + transactionId).getBody();
        assertThat(transfer.path("response").path("status").asInt()).isEqualTo(201);
        assertThat(rows(transfer.path("response").path("headers"), "name", "value"))
                .containsExactly(
                        "Content-Type | application/json",
                        "Location | /api/v1/ledger/transactions/" + transactionId,
                        "X-Request-Id | " + transfer.path("requestId").asString());
        assertThat(json.readTree(transfer.path("response").path("body").asString()))
                .isEqualTo(transaction);
        assertThat(transfer.path("entries")).isEqualTo(transaction.path("entries"));
        assertThat(rows(transfer.path("entries"), "direction", "amount", "balanceBefore", "balanceAfter"))
                .containsExactly("DEBIT | 25000 | 100000 | 75000", "CREDIT | 25000 | 0 | 25000");
        assertThat(transaction.path("requestId").asString())
                .isEqualTo(transfer.path("requestId").asString());
    }

    @Test
    void measuresEveryRequestFromTheStartOfTheRun() {
        JsonNode run = run(LEDGER_RECONCILIATION, DEFAULTS);

        double duration = run.path("durationMs").asDouble();
        double rounding = 0.002;
        assertThat(run.path("requests")).allSatisfy(request -> {
            double started = request.path("startedOffsetMs").asDouble();
            double ended = started + request.path("durationMs").asDouble();
            assertThat(started).isNotNegative();
            assertThat(request.path("decidedOffsetMs").asDouble()).isBetween(started, ended);
            assertThat(ended).isLessThanOrEqualTo(duration + rounding);
        });
    }

    @Test
    void aRepeatedPaymentMovesMoneyOnce() {
        JsonNode run = run(DUPLICATE_REQUESTS, DEFAULTS);

        assertThat(answersOf(run))
                .containsExactly(
                        "1 | Transfer | COMPLETED | null | Rp25.000 moved from Wallet A to Wallet B.",
                        "4 | Transfer | REPLAYED | Key already used | This key had already been used. The stored result was"
                                + " returned and nothing moved again.");
        assertThat(rows(run.path("requests"), "idempotencyKey", "transactionId", "httpStatus"))
                .as("the same answer to the same key")
                .hasSize(5)
                .containsOnly(rows(run.path("requests"), "idempotencyKey", "transactionId", "httpStatus")
                        .getFirst());
        assertThat(rows(run.path("requests"), "transferred", "decidedOffsetMs"))
                .filteredOn(row -> row.equals("0 | null"))
                .as("requests that changed nothing")
                .hasSize(4);
        assertThat(checksOf(run))
                .startsWith("Completed | 1 | 1 | true", "Replayed | 4 | 4 | true", "Unexpected errors | 0 | 0 | true")
                .contains("Ledger entries | 2 | 2 | true");
        assertThat(usedKeys()).isEqualTo(1);
    }

    @Test
    void aKeyCannotBeReusedForAnotherAmount() {
        JsonNode run = run(DUPLICATE_REQUESTS, Map.of("idempotency", "SHARED_KEY_CHANGED_AMOUNT"));

        assertThat(rows(run.path("requests"), "sequence", "description", "amount", "outcome", "httpStatus"))
                .containsExactly(
                        "1 | Transfer | 25000 | COMPLETED | 201",
                        "2 | Altered retry | 26000 | REJECTED | 422",
                        "3 | Altered retry | 26000 | REJECTED | 422",
                        "4 | Altered retry | 26000 | REJECTED | 422",
                        "5 | Altered retry | 26000 | REJECTED | 422");
        assertThat(answersOf(run))
                .contains(
                        "4 | Altered retry | REJECTED | Key reused with another amount | This key belongs to a transfer of"
                                + " another amount, so the request was refused. Nothing moved.");
        assertThat(checksOf(run))
                .startsWith("Completed | 1 | 1 | true", "Rejected | 4 | 4 | true", "Unexpected errors | 0 | 0 | true")
                .contains("Ledger entries | 2 | 2 | true");
        assertThat(usedKeys()).isEqualTo(1);
    }

    @Test
    void withoutASharedKeyEveryRepetitionIsAPayment() {
        JsonNode run = run(DUPLICATE_REQUESTS, Map.of("idempotency", "UNIQUE_KEYS"));

        assertThat(answersOf(run))
                .containsExactly(
                        "1 | Transfer | DECLINED | Insufficient funds | Only Rp0 was available for this Rp25.000 transfer.",
                        "4 | Transfer | COMPLETED | null | Rp25.000 moved from Wallet A to Wallet B.");
        assertThat(rows(run.path("requests"), "idempotencyKey")).doesNotHaveDuplicates();
        assertThat(usedKeys()).isEqualTo(5);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
                    AFTER_DEBIT   | 1 | The transfer crashed after 1 ledger entry was written. PostgreSQL rolled everything back. Nothing moved.
                    BEFORE_COMMIT | 2 | The transfer crashed after 2 ledger entries were written. PostgreSQL rolled everything back. Nothing moved.
                    """)
    void aCrashLeavesNothingBehindAndTheSameKeyWorksAgain(String stage, int entriesWritten, String explanation) {
        JsonNode run = run(FAILED_TRANSACTION, Map.of("faultStage", stage, "retryAfterFailure", true));

        assertThat(rows(run.path("requests"), "description", "outcome", "reason", "explanation"))
                .containsExactly(
                        "Transfer | ROLLED_BACK | Simulated crash | " + explanation,
                        "Retry with the same key | COMPLETED | null | Rp40.000 moved from Wallet A to Wallet B.");
        assertThat(checksOf(run))
                .startsWith(
                        "Completed | 1 | 1 | true", "Rolled back | 1 | 1 | true", "Unexpected errors | 0 | 0 | true")
                .contains("Ledger entries | 2 | 2 | true");

        JsonNode crash = run.path("requests").path(0);
        JsonNode retry = run.path("requests").path(1);
        assertThat(rows(crash.path("request").path("headers"), "name", "value")).contains("X-Sandbox-Fault | " + stage);
        assertThat(rows(retry.path("request").path("headers"), "name")).doesNotContain("X-Sandbox-Fault");
        assertThat(retry.path("idempotencyKey")).isEqualTo(crash.path("idempotencyKey"));
        assertThat(retry.path("request").path("body"))
                .isEqualTo(crash.path("request").path("body"));
        assertThat(json.readTree(crash.path("response").path("body").asString())
                        .path("entriesWritten")
                        .asInt())
                .isEqualTo(entriesWritten);
        assertThat(rows(run.path("requests"), "transactionId", "transferred"))
                .first()
                .isEqualTo("null | 0");
        assertThat(jdbc.sql("select count(*) from ledger_transaction where request_id = :requestId")
                        .param("requestId", crash.path("requestId").asString())
                        .query(Long.class)
                        .single())
                .isZero();
        assertThat(usedKeys()).isEqualTo(1);
    }

    @Test
    void nobodyGetsAtTheWalletOfAnotherUser() {
        JsonNode run = run(UNAUTHORIZED_ACCESS, DEFAULTS);

        assertThat(rows(run.path("requests"), "sequence", "action", "direction", "description", "amount", "httpStatus"))
                .containsExactly(
                        "1 | READ_WALLET | null | Read wallet | null | 404",
                        "2 | READ_HISTORY | null | Read history | null | 404",
                        "3 | TRANSFER | SOURCE_TO_DESTINATION | Transfer out | 50000 | 404",
                        "4 | TRANSFER | SOURCE_TO_DESTINATION | Missing token | 50000 | 401",
                        "5 | TRANSFER | SOURCE_TO_DESTINATION | Forged token | 50000 | 401");
        assertThat(rows(run.path("requests"), "outcome", "reason", "explanation"))
                .containsExactly(
                        "BLOCKED | Not your wallet | The wallet belongs to another user, so LedgerX answered as if it did"
                                + " not exist.",
                        "BLOCKED | Not your wallet | The wallet belongs to another user, so LedgerX answered as if it did"
                                + " not exist.",
                        "BLOCKED | Not your wallet | The wallet belongs to another user, so LedgerX answered as if it did"
                                + " not exist. Nothing moved.",
                        "BLOCKED | No access token | The request did not prove who sent it, so it was turned away. Nothing"
                                + " moved.",
                        "BLOCKED | Forged token | The token claimed to belong to the owner of the wallet, but its signature"
                                + " did not match. Nothing moved.");
        assertThat(run.path("requests")
                        .valueStream()
                        .map(request -> rows(request.path("request").path("headers"), "name", "value")
                                .contains("Authorization | Bearer ••••••")))
                .as("requests with a token")
                .containsExactly(true, true, true, false, true);
        assertThat(checksOf(run))
                .containsExactly(
                        "Blocked | 5 | 5 | true",
                        "Unexpected errors | 0 | 0 | true",
                        "Private wallet balance | 100000 | 100000 | true",
                        "Wallet B balance | 0 | 0 | true",
                        "Total funds | 100000 | 100000 | true",
                        "Ledger entries | 0 | 0 | true",
                        "Answers that differ from the ledger | 0 | 0 | true",
                        "Ledger | Balanced | Balanced | true",
                        "Negative balances | 0 | 0 | true");
    }

    /** The victim has to be a real, separate user. Otherwise the refusals would prove nothing. */
    @Test
    void theOtherUserIsARealOneAndLosesNothing() {
        JsonNode run = run(UNAUTHORIZED_ACCESS, DEFAULTS);

        Map<String, Object> victim =
                jdbc.sql("""
                        select owner.id, owner.kind, owner.email, owner.password_hash, w.id as workspace_id,
                               wallet.name, wallet.purpose
                          from wallet
                          join workspace w on w.id = wallet.workspace_id
                          join app_user owner on owner.id = w.owner_id
                         where wallet.id = :wallet
                        """).param("wallet", source(run)).query().singleRow();
        assertThat(victim)
                .containsEntry("kind", "SIMULATED")
                .containsEntry("email", null)
                .containsEntry("password_hash", null)
                .containsEntry("name", "Private wallet")
                .containsEntry("purpose", "STANDARD");
        assertThat(victim.get("id")).isNotEqualTo(user.id());
        assertThat(ledgerOf((UUID) victim.get("workspace_id")))
                .as("nothing but the money the wallet was opened with")
                .containsExactly("TOP_UP 100000");
        assertThat(ledgerOf(user.workspaceId())).isEmpty();
        assertBalance(source(run), 100_000);
    }

    /** Transfers in opposite directions want the same two locks, which is the classic way into a deadlock. */
    @Test
    void theBooksMatchAfterTrafficInBothDirections() {
        JsonNode run = run(LEDGER_RECONCILIATION, DEFAULTS);

        assertThat(rows(run.path("requests"), "sequence", "direction"))
                .startsWith("1 | SOURCE_TO_DESTINATION", "2 | DESTINATION_TO_SOURCE", "3 | SOURCE_TO_DESTINATION");
        assertThat(answersOf(run))
                .containsExactly(
                        "10 | Transfer | COMPLETED | null | Rp5.000 moved from Wallet A to Wallet B.",
                        "10 | Transfer | COMPLETED | null | Rp5.000 moved from Wallet B to Wallet A.");
        assertThat(checksOf(run))
                .containsExactly(
                        "Completed | 20 | 20 | true",
                        "Unexpected errors | 0 | 0 | true",
                        "Requests in flight at once | At least 2 | %s | true"
                                .formatted(run.path("actual").path("peakConcurrency")),
                        "Wallet A balance | 100000 | 100000 | true",
                        "Wallet B balance | 100000 | 100000 | true",
                        "Total funds | 200000 | 200000 | true",
                        "Ledger entries | 40 | 40 | true",
                        "Answers that differ from the ledger | 0 | 0 | true",
                        "Ledger | Balanced | Balanced | true",
                        "Negative balances | 0 | 0 | true");
        assertThat(run.path("drift").isNull()).isTrue();
    }

    @Test
    void reconciliationNoticesAFalsifiedBalance() {
        JsonNode run = run(LEDGER_RECONCILIATION, Map.of("driftAmount", 7_000));

        assertThat(run.path("status").asString()).isEqualTo("PASSED");
        assertThat(run.path("drift")).isEqualTo(json.readTree("""
                        {"walletName": "Wallet A", "injected": 7000, "detected": true, "reportedDifference": 7000,
                         "revertedAfterwards": true}
                        """));
        assertThat(checksOf(run)).last().isEqualTo("Tampering detected | 7000 | 7000 | true");
        assertBalance(source(run), 100_000);
    }

    /** Whether the money suffices depends on who comes first. The run then promises nothing but still checks the rules. */
    @Test
    void anOpenOutcomeIsNotPredicted() {
        JsonNode run = run(LEDGER_RECONCILIATION, Map.of("requestCount", 10, "amount", 60_000));

        assertThat(run.path("status").asString()).isEqualTo("PASSED");
        assertThat(run.path("expected")).isEqualTo(json.readTree("""
                        {"determinable": false, "basis": "Depends on the order in which the transfers run.", "counts": null,
                         "finalBalances": null}
                        """));
        assertThat(countOf(run, "completed") + countOf(run, "declined")).isEqualTo(10);
        assertThat(rows(run.path("checks"), "label", "expected", "passed"))
                .contains("Completed | null | null", "Wallet A balance | null | null", "Wallet B balance | null | null")
                .contains(
                        "Unexpected errors | 0 | true",
                        "Total funds | 200000 | true",
                        "Ledger entries | %d | true".formatted(2 * countOf(run, "completed")),
                        "Answers that differ from the ledger | 0 | true",
                        "Ledger | Balanced | true",
                        "Negative balances | 0 | true");
        assertThat(transfersInLedger(run)).containsExactly(countOf(run, "completed"), countOf(run, "declined"));

        JsonNode balances = run.path("actual").path("finalBalances");
        assertBalance(source(run), balances.path("source").asLong());
        assertBalance(destination(run), balances.path("destination").asLong());
    }

    private static List<String> checksOf(JsonNode run) {
        return rows(run.path("checks"), "label", "expected", "actual", "passed");
    }

    /** Sorted, because nobody can tell which request of a race gets which answer. */
    private static List<String> answersOf(JsonNode run) {
        return counted(rows(run.path("requests"), "description", "outcome", "reason", "explanation")).stream()
                .sorted()
                .toList();
    }

    /** The requests of a run, grouped like a preview groups them. What a read reveals would leave the source as well. */
    private static List<String> lanesOf(JsonNode run) {
        return counted(rows(run.path("requests"), "direction", "amount").stream()
                .map(row -> row.replace("null | null", "SOURCE_TO_DESTINATION | null"))
                .toList());
    }

    /** Puts the number of its appearances in front of every different row. */
    private static List<String> counted(List<String> rows) {
        return rows.stream()
                .collect(Collectors.groupingBy(Function.identity(), LinkedHashMap::new, Collectors.counting()))
                .entrySet()
                .stream()
                .map(row -> row.getValue() + " | " + row.getKey())
                .toList();
    }

    /** How many requests had which outcome, in alphabetical order. */
    private static String outcomesOf(JsonNode run) {
        return rows(run.path("requests"), "outcome").stream()
                .collect(Collectors.groupingBy(Function.identity(), TreeMap::new, Collectors.counting()))
                .entrySet()
                .stream()
                .map(outcome -> outcome.getValue() + " " + outcome.getKey())
                .collect(Collectors.joining(", "));
    }

    private static long countOf(JsonNode run, String outcome) {
        return run.path("actual").path("counts").path(outcome).asLong();
    }

    private List<Long> transfersInLedger(JsonNode run) {
        return jdbc.sql("""
                        select count(*) filter (where status = 'POSTED') as posted,
                               count(*) filter (where status = 'DECLINED') as declined
                          from ledger_transaction
                         where correlation_id = :run and type = 'TRANSFER'
                        """)
                .param("run", idOf(run))
                .query((row, index) -> List.of(row.getLong("posted"), row.getLong("declined")))
                .single();
    }

    private List<String> ledgerOf(UUID workspaceId) {
        return jdbc.sql("select type || ' ' || amount from ledger_transaction where workspace_id = :workspaceId")
                .param("workspaceId", workspaceId)
                .query(String.class)
                .list();
    }

    /** Every key that left a trace. The workspace contains nothing but the run. */
    private long usedKeys() {
        return jdbc.sql("select count(*) from idempotency_record where workspace_id = :workspaceId")
                .param("workspaceId", user.workspaceId())
                .query(Long.class)
                .single();
    }
}
