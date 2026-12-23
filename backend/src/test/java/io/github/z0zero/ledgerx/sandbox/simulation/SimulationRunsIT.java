package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.CONCURRENT_TRANSFERS;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.LEDGER_RECONCILIATION;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.NORMAL_TRANSFER;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.UNAUTHORIZED_ACCESS;
import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** What remains of a run, where it shows up and who can see it. */
class SimulationRunsIT extends SimulationIntegrationTest {

    @Autowired
    JsonMapper json;

    @ParameterizedTest
    @EnumSource
    void theStoredRunIsTheOneThatWasReturned(ScenarioId scenario) {
        JsonNode returned = run(scenario, DEFAULTS);

        assertThat(user.get(SIMULATIONS + "/" + idOf(returned)).getBody()).isEqualTo(returned);
        assertThat(jdbc.sql("select result from simulation_run where id = :id")
                        .param("id", idOf(returned))
                        .query((row, index) -> json.readTree(row.getString("result")))
                        .single())
                .isEqualTo(returned);
    }

    @Test
    void theHistoryStartsWithTheLatestRun() {
        run(NORMAL_TRANSFER, DEFAULTS);
        run(CONCURRENT_TRANSFERS, Map.of("requestCount", 7));
        JsonNode latest = run(UNAUTHORIZED_ACCESS, DEFAULTS);

        JsonNode runs = user.get(SIMULATIONS).getBody().path("runs");

        assertThat(rows(runs, "number", "scenario", "status", "requestCount"))
                .containsExactly(
                        "3 | UNAUTHORIZED_ACCESS | PASSED | 5",
                        "2 | CONCURRENT_TRANSFERS | PASSED | 7",
                        "1 | NORMAL_TRANSFER | PASSED | 1");
        assertThat(idOf(runs.path(0))).isEqualTo(idOf(latest));
        assertThat(runs.path(0).path("startedAt")).isEqualTo(latest.path("startedAt"));
        assertThat(rows(user.get(SIMULATIONS + "?limit=2").getBody().path("runs"), "number"))
                .containsExactly("3", "2");
        assertThat(Stream.of("0", "51", "all").map(limit -> codeOf(user.get(SIMULATIONS + "?limit=" + limit))))
                .containsOnly(ErrorCode.VALIDATION_FAILED.name());
    }

    @Test
    void nobodyElseSeesARun() {
        JsonNode run = run(CONCURRENT_TRANSFERS, DEFAULTS);
        ApiUser other = newUser();
        JsonNode runOfOther = run(other, NORMAL_TRANSFER, DEFAULTS);

        ResponseEntity<JsonNode> refused = other.get(SIMULATIONS + "/" + idOf(run));
        assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(codeOf(refused)).isEqualTo(ErrorCode.SIMULATION_NOT_FOUND.name());
        assertThat(refused.getBody().path("detail"))
                .as("the same answer as for a run that does not exist")
                .isEqualTo(other.get(SIMULATIONS + "/" + UUID.randomUUID())
                        .getBody()
                        .path("detail"));
        assertThat(rows(other.get(SIMULATIONS).getBody().path("runs"), "id", "number"))
                .containsExactly(idOf(runOfOther) + " | 1");
        assertThat(rows(user.get(SIMULATIONS).getBody().path("runs"), "id", "number"))
                .containsExactly(idOf(run) + " | 1");
        assertThat(rows(other.get("/api/v1/activity").getBody().path("items"), "simulationRunId"))
                .containsExactly(idOf(runOfOther).toString());
        assertThat(transactionsOf(other, run)).isEmpty();
        assertThat(codeOf(other.get("/api/v1/wallets/" + source(run)))).isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
    }

    @Test
    void theUsersOwnWalletsStayAsTheyWere() {
        user.openWallet("Savings", 30_000);
        user.openWallet("Wallet A", 20_000);
        JsonNode before = user.get("/api/v1/wallets").getBody();

        run(CONCURRENT_TRANSFERS, DEFAULTS);
        run(UNAUTHORIZED_ACCESS, DEFAULTS);

        assertThat(user.get("/api/v1/wallets").getBody()).isEqualTo(before);
    }

    @Test
    void everyTransactionLeadsBackToItsRun() {
        run(NORMAL_TRANSFER, DEFAULTS);
        JsonNode run = run(CONCURRENT_TRANSFERS, DEFAULTS);

        JsonNode transactions = transactionsOf(user, run);

        assertThat(rows(transactions, "type", "status", "amount", "origin", "correlationId"))
                .containsExactly(
                        "TRANSFER | DECLINED | 80000 | Run 2 · Concurrent transfers | " + idOf(run),
                        "TRANSFER | POSTED | 80000 | Run 2 · Concurrent transfers | " + idOf(run),
                        "TOP_UP | POSTED | 100000 | Run 2 · Concurrent transfers | " + idOf(run));
        assertThat(rows(run.path("requests"), "requestId"))
                .containsExactlyInAnyOrderElementsOf(
                        rows(transactions, "requestId").subList(0, 2));
        assertThat(jdbc.sql("""
                                select r.run_number
                                  from ledger_transaction t
                                  join simulation_run r on r.id = t.correlation_id
                                 where t.workspace_id = :workspaceId
                                 order by t.created_at
                                """)
                        .param("workspaceId", user.workspaceId())
                        .query(Integer.class)
                        .list())
                .containsExactly(1, 1, 2, 2, 2);
    }

    @Test
    void aRunIsOneActivity() {
        JsonNode single = run(NORMAL_TRANSFER, DEFAULTS);
        JsonNode race = run(CONCURRENT_TRANSFERS, Map.of("requestCount", 50));

        assertThat(rows(
                        user.get("/api/v1/activity").getBody().path("items"),
                        "kind",
                        "title",
                        "subject",
                        "status",
                        "simulationRunId",
                        "transactionId"))
                .containsExactly(
                        "SIMULATION | Concurrent transfers | 50 requests | PASSED | " + idOf(race) + " | null",
                        "SIMULATION | Normal transfer | 1 request | PASSED | " + idOf(single) + " | null");
    }

    /** After a crash of the server nobody works on the run anymore, although it is still stored as running. */
    @ParameterizedTest
    @EnumSource
    void aRunThatNeverEndedIsInterrupted(ScenarioId scenario) {
        JsonNode completed = run(scenario, DEFAULTS);
        jdbc.sql("update simulation_run set status = 'RUNNING', result = null, finished_at = null where id = :id")
                .param("id", idOf(completed))
                .update();

        JsonNode interrupted = user.get(SIMULATIONS + "/" + idOf(completed)).getBody();

        assertThat(interrupted.path("status").asString()).isEqualTo("INTERRUPTED");
        assertThat(List.of("id", "number", "scenario", "config", "startedAt", "expected"))
                .allSatisfy(field -> assertThat(interrupted.path(field)).isEqualTo(completed.path(field)));
        assertThat(rows(interrupted.path("wallets"), "role", "id", "name", "owner", "balanceBefore"))
                .isEqualTo(rows(completed.path("wallets"), "role", "id", "name", "owner", "balanceBefore"));
        assertThat(rows(interrupted.path("wallets"), "balanceAfter")).containsOnly("null");
        assertThat(List.of("finishedAt", "durationMs", "actual", "drift"))
                .allSatisfy(field ->
                        assertThat(interrupted.path(field).isNull()).as(field).isTrue());
        assertThat(interrupted.path("checks")).isEmpty();
        assertThat(interrupted.path("requests")).isEmpty();
        assertThat(rows(user.get(SIMULATIONS).getBody().path("runs"), "status")).containsExactly("INTERRUPTED");
        assertThat(rows(user.get("/api/v1/activity").getBody().path("items"), "status"))
                .containsExactly("INTERRUPTED");
    }

    @Test
    void aResetStartsANewHistory() {
        JsonNode run = run(LEDGER_RECONCILIATION, DEFAULTS);

        assertThat(user.post("/api/v1/sandbox/reset", Map.of()).getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(codeOf(user.get(SIMULATIONS + "/" + idOf(run)))).isEqualTo(ErrorCode.SIMULATION_NOT_FOUND.name());
        assertThat(user.get(SIMULATIONS).getBody().path("runs")).isEmpty();
        assertThat(run(NORMAL_TRANSFER, DEFAULTS).path("number").asInt()).isEqualTo(1);
    }

    private static JsonNode transactionsOf(ApiUser user, JsonNode run) {
        return user.get("/api/v1/ledger/transactions?source=SIMULATIONS&runId=" + idOf(run))
                .getBody()
                .path("items");
    }
}
