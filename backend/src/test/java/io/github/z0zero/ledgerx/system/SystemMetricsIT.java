package io.github.z0zero.ledgerx.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.zaxxer.hikari.HikariDataSource;
import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.ledger.Accounts;
import io.github.z0zero.ledgerx.ledger.PostingCommand;
import io.github.z0zero.ledgerx.ledger.PostingEngine;
import io.github.z0zero.ledgerx.ledger.TransactionType;
import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import io.github.z0zero.ledgerx.wallet.Wallets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Isolated;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/** Runs alone: the counters belong to the whole application, and one test takes all database connections. */
@Isolated
class SystemMetricsIT extends IntegrationTest {

    @Autowired
    HikariDataSource dataSource;

    @Autowired
    Wallets wallets;

    @Autowired
    Accounts accounts;

    @Autowired
    PostingEngine engine;

    @Autowired
    TransactionTemplate inTransaction;

    ApiUser user;

    @BeforeEach
    void signIn() {
        user = newUser();
    }

    @Test
    void describesTheRunningApplication() {
        JsonNode metrics = metrics();

        Instant collectedAt = Instant.parse(metrics.path("collectedAt").asString());
        Instant startedAt = Instant.parse(metrics.path("startedAt").asString());
        assertThat(collectedAt).isCloseTo(Instant.now(), within(10, ChronoUnit.SECONDS));
        assertThat(startedAt).isBefore(collectedAt);
        assertThat(metrics.path("uptimeSeconds").asLong())
                .isEqualTo(Duration.between(startedAt, collectedAt).toSeconds());
        assertThat(metrics.path("version").asString()).matches("\\d+\\.\\d+\\.\\d+.*");

        JsonNode database = metrics.path("database");
        assertThat(database.path("status").asString()).isEqualTo("UP");
        assertThat(database.path("version").asString())
                .isEqualTo(jdbc.sql("show server_version").query(String.class).single());
        assertThat(database.path("pingMs").asDouble()).isBetween(0.001, 2_000.0);

        JsonNode pool = metrics.path("connectionPool");
        assertThat(pool.path("max").asInt()).isEqualTo(20);
        assertThat(pool.path("total").asInt()).isBetween(1, 20);
        assertThat(pool.path("active").asInt() + pool.path("idle").asInt())
                .isEqualTo(pool.path("total").asInt());

        JsonNode memory = metrics.path("memory");
        assertThat(memory.path("heapUsedBytes").asLong())
                .isBetween(1L, memory.path("heapMaxBytes").asLong());
    }

    @Test
    void measuresTheRequestsOfTheApi() {
        Snapshot before = snapshot();
        user.get("/api/v1/wallets");
        user.get("/api/v1/wallets/" + UUID.randomUUID());
        anonymous().get("/api/v1/wallets");

        Snapshot after = snapshot();

        assertThat(after.requests() - before.requests()).isEqualTo(3);
        assertThat(after.clientErrors() - before.clientErrors())
                .as("the unknown wallet and the missing token")
                .isEqualTo(2);
        assertThat(after.serverErrors()).isEqualTo(before.serverErrors());

        JsonNode traffic = metrics().path("traffic");
        assertThat(traffic.path("windowSeconds").asInt()).isEqualTo(300);
        assertThat(traffic.path("series")).hasSize(60);
        assertThat(traffic.path("series")
                        .valueStream()
                        .mapToLong(step -> step.path("requests").asLong())
                        .sum())
                .isEqualTo(traffic.path("requests").asLong());
        JsonNode latency = traffic.path("latencyMs");
        assertThat(List.of(
                        latency.path("p50").asDouble(),
                        latency.path("p95").asDouble(),
                        latency.path("p99").asDouble(),
                        latency.path("max").asDouble()))
                .isSorted()
                .allMatch(milliseconds -> milliseconds > 0);
    }

    /** Otherwise the page would mostly measure itself. */
    @Test
    void doesNotMeasureTheSystemPageAndTheSandbox() {
        Snapshot before = snapshot();
        anonymous().get("/api/v1/system/metrics");
        user.get("/api/v1/sandbox/unknown");
        user.get("/actuator/health");

        assertThat(snapshot()).isEqualTo(before);
    }

    @Test
    void aDeclinedTransferIsNoError() {
        UUID source = user.openWallet("Source", 1_000);
        UUID destination = user.openWallet("Destination");
        Snapshot before = snapshot();

        assertThat(codeOf(user.transfer(source, destination, 5_000, "transfer-1")))
                .isEqualTo(ErrorCode.INSUFFICIENT_FUNDS.name());
        assertThat(codeOf(user.transfer(source, destination, 5_000, "transfer-1")))
                .isEqualTo(ErrorCode.INSUFFICIENT_FUNDS.name());
        assertThat(codeOf(user.transfer(source, destination, 6_000, "transfer-1")))
                .isEqualTo(ErrorCode.IDEMPOTENCY_KEY_REUSED.name());
        assertThat(user.transfer(source, destination, 1_000, "transfer-2").getStatusCode())
                .isEqualTo(HttpStatus.CREATED);

        Snapshot after = snapshot();
        assertThat(after.requests() - before.requests()).isEqualTo(4);
        assertThat(after.clientErrors() - before.clientErrors())
                .as("the reused key")
                .isEqualTo(1);
        assertThat(after.serverErrors()).isEqualTo(before.serverErrors());
        assertThat(after.declined() - before.declined()).isEqualTo(1);
        assertThat(after.replayed() - before.replayed()).isEqualTo(1);
        assertThat(after.keyConflicts() - before.keyConflicts()).isEqualTo(1);
        assertThat(after.posted() - before.posted()).isEqualTo(1);
    }

    @Test
    void anInjectedFaultIsNoServerError() {
        ApiUser simulation = as(user, Scopes.WALLET, Scopes.SIMULATION);
        UUID runId = insertRun();
        UUID source = openSimulationWallet("Wallet A", runId);
        UUID destination = openSimulationWallet("Wallet B", runId);
        fund(source, runId);
        Snapshot before = snapshot();

        ResponseEntity<JsonNode> crashed =
                simulation.post("/api/v1/transfers", ApiUser.transferBody(source, destination, 40_000), headers -> {
                    headers.set(ApiUser.IDEMPOTENCY_KEY, "transfer-1");
                    headers.set("X-Sandbox-Fault", "AFTER_DEBIT");
                });

        assertThat(codeOf(crashed)).isEqualTo(ErrorCode.INJECTED_FAULT.name());
        Snapshot after = snapshot();
        assertThat(after.requests() - before.requests()).isEqualTo(1);
        assertThat(after.injectedFaults() - before.injectedFaults()).isEqualTo(1);
        assertThat(after.serverErrors()).isEqualTo(before.serverErrors());
        assertThat(after.rolledBack() - before.rolledBack()).isEqualTo(1);
    }

    @Test
    void answersInTimeWhenNoDatabaseConnectionIsFree() throws SQLException {
        List<Connection> taken = new ArrayList<>();
        try {
            for (int index = 0; index < dataSource.getMaximumPoolSize(); index++) {
                taken.add(dataSource.getConnection());
            }
            long startedAt = System.nanoTime();

            JsonNode metrics = metrics();

            assertThat(Duration.ofNanos(System.nanoTime() - startedAt)).isLessThan(Duration.ofSeconds(4));
            JsonNode database = metrics.path("database");
            assertThat(database.path("status").asString()).isEqualTo("DOWN");
            assertThat(database.path("version").isNull()).isTrue();
            assertThat(database.path("pingMs").isNull()).isTrue();
            assertThat(metrics.path("connectionPool").path("active").asInt()).isEqualTo(20);
            assertThat(metrics.path("connectionPool").path("idle").asInt()).isZero();
        } finally {
            for (Connection connection : taken) {
                connection.close();
            }
        }
        assertThat(metrics().path("database").path("status").asString()).isEqualTo("UP");
    }

    @Test
    void isOpenToSandboxSessionsOnly() {
        ResponseEntity<JsonNode> withoutToken = anonymous().get("/api/v1/system/metrics");
        assertThat(withoutToken.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(codeOf(withoutToken)).isEqualTo(ErrorCode.UNAUTHENTICATED.name());

        ResponseEntity<JsonNode> withoutScope = as(user, Scopes.WALLET).get("/api/v1/system/metrics");
        assertThat(withoutScope.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(codeOf(withoutScope)).isEqualTo(ErrorCode.ACCESS_DENIED.name());
    }

    private JsonNode metrics() {
        ResponseEntity<JsonNode> response = user.get("/api/v1/system/metrics");
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private Snapshot snapshot() {
        JsonNode metrics = metrics();
        JsonNode traffic = metrics.path("traffic");
        JsonNode transactions = metrics.path("transactions");
        return new Snapshot(
                traffic.path("requests").asLong(),
                traffic.path("clientErrors").asLong(),
                traffic.path("serverErrors").asLong(),
                traffic.path("injectedFaults").asLong(),
                transactions.path("posted").asLong(),
                transactions.path("declined").asLong(),
                transactions.path("replayed").asLong(),
                transactions.path("keyConflicts").asLong(),
                transactions.path("rolledBack").asLong());
    }

    private record Snapshot(
            long requests,
            long clientErrors,
            long serverErrors,
            long injectedFaults,
            long posted,
            long declined,
            long replayed,
            long keyConflicts,
            long rolledBack) {}

    private UUID insertRun() {
        UUID runId = Ids.next();
        jdbc.sql("""
                        insert into simulation_run
                               (id, workspace_id, run_number, scenario, status, request_count, config, started_at)
                        values (:id, :workspace, 1, 'TRANSACTION_ROLLBACK', 'RUNNING', 1, '{}', now())
                        """).param("id", runId).param("workspace", user.workspaceId()).update();
        return runId;
    }

    private UUID openSimulationWallet(String name, UUID runId) {
        return inTransaction.execute(status -> wallets.openForSimulation(user.workspaceId(), name, runId, "Run 1")
                .id());
    }

    private void fund(UUID wallet, UUID runId) {
        inTransaction.executeWithoutResult(status -> engine.post(new PostingCommand(
                Ids.next(),
                user.workspaceId(),
                TransactionType.TOP_UP,
                accounts.fundingSource(user.workspaceId()),
                wallet,
                Money.of(100_000),
                null,
                runId,
                user.id(),
                "req_setup")));
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
