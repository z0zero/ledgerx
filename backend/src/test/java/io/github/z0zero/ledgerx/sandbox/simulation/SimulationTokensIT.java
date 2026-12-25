package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.NORMAL_TRANSFER;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.UNAUTHORIZED_ACCESS;
import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.identity.AccessTokens;
import io.github.z0zero.ledgerx.identity.Scopes;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.parallel.Isolated;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.logging.LogLevel;
import org.springframework.boot.logging.LoggingSystem;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

/** The engine works with a powerful token of its own and with a forged one. Neither of them may ever get out. */
@Isolated("The log must not contain what other tests do at the same time")
@ExtendWith(OutputCaptureExtension.class)
class SimulationTokensIT extends SimulationIntegrationTest {

    /** The header and the claims of a token are JSON objects, and every encoded JSON object begins like this. */
    private static final Pattern TOKEN = Pattern.compile("eyJ[\\w-]{10,}");

    private static final List<String> VERBOSE = List.of("org.springframework.web", "org.springframework.security");

    @Autowired
    AccessTokens accessTokens;

    @Autowired
    LoggingSystem logging;

    /** Without this, nothing about the requests would be logged, and the search for a token would prove nothing. */
    @BeforeEach
    void logEveryRequest() {
        VERBOSE.forEach(logger -> logging.setLogLevel(logger, LogLevel.DEBUG));
    }

    @AfterEach
    void logAsUsual() {
        VERBOSE.forEach(logger -> logging.setLogLevel(logger, null));
    }

    @Test
    void neverLeaveTheEngine(CapturedOutput log) {
        ResponseEntity<JsonNode> transfer = start(user, NORMAL_TRANSFER, DEFAULTS);
        ResponseEntity<JsonNode> attack = start(user, UNAUTHORIZED_ACCESS, DEFAULTS);

        assertThat(Stream.of(
                        transfer,
                        attack,
                        user.get(SIMULATIONS + "/" + idOf(attack.getBody())),
                        user.get(SIMULATIONS),
                        user.get("/api/v1/activity"),
                        user.get("/api/v1/ledger/transactions")))
                .allSatisfy(response -> assertThat(response.toString()).doesNotContainPattern(TOKEN));
        assertThat(everythingStoredFor(user.workspaceId(), workspaceOf(source(attack.getBody()))))
                .as("2 runs, 4 wallets, 6 accounts, 3 transactions, 6 entries and 1 idempotency key")
                .hasSize(22)
                .allSatisfy(row -> assertThat(row).doesNotContainPattern(TOKEN));
        assertThat(log.getAll())
                .contains(requestIdsOf(transfer))
                .contains(requestIdsOf(attack))
                .doesNotContainPattern(TOKEN);

        assertThat(accessTokens.issue(user.id(), Duration.ofMinutes(1), Scopes.SIMULATION))
                .as("what the search would have found")
                .containsPattern(TOKEN);
    }

    private static List<String> requestIdsOf(ResponseEntity<JsonNode> run) {
        return rows(run.getBody().path("requests"), "requestId");
    }

    private UUID workspaceOf(UUID wallet) {
        return jdbc.sql("select workspace_id from wallet where id = :id")
                .param("id", wallet)
                .query(UUID.class)
                .single();
    }

    private List<String> everythingStoredFor(UUID... workspaces) {
        return Stream.of(
                        "simulation_run",
                        "wallet",
                        "ledger_account",
                        "ledger_transaction",
                        "ledger_entry",
                        "idempotency_record")
                .flatMap(table -> jdbc
                        .sql("select t::text from " + table + " t where workspace_id in (:workspaces)")
                        .param("workspaces", List.of(workspaces))
                        .query(String.class)
                        .list()
                        .stream())
                .toList();
    }
}
