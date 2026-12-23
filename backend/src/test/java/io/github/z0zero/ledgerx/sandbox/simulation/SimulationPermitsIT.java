package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.CONCURRENT_TRANSFERS;
import static io.github.z0zero.ledgerx.sandbox.simulation.ScenarioId.NORMAL_TRANSFER;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.CannotCreateTransactionException;
import tools.jackson.databind.JsonNode;

/** Who may run a simulation right now, and that a permit always comes back. */
@Import(Sabotage.class)
class SimulationPermitsIT extends SimulationIntegrationTest {

    /** One more than there are permits. If every failure kept one, the last attempt would be refused for that reason. */
    private static final int MORE_THAN_PERMITS = 4;

    @Autowired
    Sabotage sabotage;

    @AfterEach
    void repair() {
        sabotage.undo();
    }

    @Test
    void aUserRunsOneSimulationAtATime() throws SQLException {
        CompletableFuture<ResponseEntity<JsonNode>> first;
        try (Connection held = holdTransfersOf(user)) {
            first = startAndAwaitTransfers(user);

            ResponseEntity<JsonNode> second = start(user, NORMAL_TRANSFER, DEFAULTS);

            assertThat(second.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(codeOf(second)).isEqualTo(ErrorCode.SIMULATION_IN_PROGRESS.name());
            assertThat(codeOf(user.post("/api/v1/sandbox/reset", Map.of())))
                    .isEqualTo(ErrorCode.SIMULATION_IN_PROGRESS.name());
            assertThat(run(newUser(), NORMAL_TRANSFER, DEFAULTS).path("status").asString())
                    .as("other users are not affected")
                    .isEqualTo("PASSED");
            assertThat(first).isNotDone();
        }

        assertThat(first.join().getBody().path("status").asString()).isEqualTo("PASSED");
        assertThat(run(NORMAL_TRANSFER, DEFAULTS).path("number").asInt())
                .as("the refused run left no trace")
                .isEqualTo(2);
    }

    @Test
    void aRunCanBeWatchedWhileItIsGoingOn() throws SQLException {
        CompletableFuture<ResponseEntity<JsonNode>> started;
        try (Connection held = holdTransfersOf(user)) {
            started = startAndAwaitTransfers(user);
            String id = user.get(SIMULATIONS)
                    .getBody()
                    .path("runs")
                    .path(0)
                    .path("id")
                    .asString();

            JsonNode running = user.get(SIMULATIONS + "/" + id).getBody();

            assertThat(rows(running.path("wallets"), "name", "balanceBefore", "balanceAfter"))
                    .containsExactly("Wallet A | 0 | null", "Wallet B | 0 | null");
            assertThat(running.path("status").asString()).isEqualTo("RUNNING");
            assertThat(running.path("actual").isNull()).isTrue();
            assertThat(running.path("checks")).isEmpty();
            assertThat(rows(user.get("/api/v1/activity").getBody().path("items"), "status"))
                    .containsExactly("RUNNING");
        }

        assertThat(started.join().getBody().path("status").asString()).isEqualTo("PASSED");
    }

    @Test
    void onlyThreeSimulationsRunAtATime() throws SQLException {
        List<ApiUser> others = Stream.generate(this::newUser).limit(3).toList();
        List<CompletableFuture<ResponseEntity<JsonNode>>> running;
        try (Connection held = holdTransfersOf(others.toArray(ApiUser[]::new))) {
            running = others.stream().map(this::startAndAwaitTransfers).toList();

            ResponseEntity<JsonNode> refused = start(user, NORMAL_TRANSFER, DEFAULTS);

            assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
            assertThat(codeOf(refused)).isEqualTo(ErrorCode.SANDBOX_BUSY.name());
            assertThat(refused.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)).isEqualTo("2");
            assertThat(running).noneMatch(CompletableFuture::isDone);
        }

        assertThat(running)
                .allSatisfy(
                        run -> assertThat(run.join().getBody().path("status").asString())
                                .isEqualTo("PASSED"));
        assertThat(run(NORMAL_TRANSFER, DEFAULTS).path("number").asInt())
                .as("the refused user can run a simulation now, and the refusal left no trace")
                .isEqualTo(1);
    }

    /** 150 requests compete for 20 database connections, and every user still gets exactly their own result. */
    @Test
    void runsOfDifferentUsersDoNotMix() {
        List<ApiUser> users = Stream.generate(this::newUser).limit(3).toList();
        List<Integer> amounts = List.of(10_000, 25_000, 40_000);

        List<JsonNode> runs = Concurrently.run(
                3,
                index -> run(
                        users.get(index),
                        CONCURRENT_TRANSFERS,
                        Map.of("requestCount", 50, "amount", amounts.get(index))));

        assertThat(runs)
                .extracting(run -> run.path("status").asString() + " "
                        + run.path("actual").path("counts").path("completed"))
                .containsExactly("PASSED 10", "PASSED 4", "PASSED 2");
        assertBalance(destination(runs.get(0)), 100_000);
        assertBalance(destination(runs.get(1)), 100_000);
        assertBalance(destination(runs.get(2)), 80_000);
    }

    @Test
    void aRunThatCannotStartGivesItsPermitsBack() {
        updateWorkspace("status = 'ARCHIVED', archived_at = now()");

        assertThat(IntStream.range(0, MORE_THAN_PERMITS)
                        .mapToObj(attempt -> codeOf(start(user, NORMAL_TRANSFER, DEFAULTS))))
                .containsOnly(ErrorCode.UNAUTHENTICATED.name());

        updateWorkspace("status = 'ACTIVE', archived_at = null");
        assertThat(run(NORMAL_TRANSFER, DEFAULTS).path("number").asInt()).isEqualTo(1);
    }

    /** Without the observation there is no verdict, so these runs must not look like successful or running ones either. */
    @Test
    void aRunThatBreaksOffGivesItsPermitsBack() {
        sabotage.replace("runObserver.observe", call -> {
            throw new CannotCreateTransactionException("No database connection is left");
        });

        assertThat(IntStream.range(0, MORE_THAN_PERMITS)
                        .mapToObj(attempt -> codeOf(start(user, NORMAL_TRANSFER, DEFAULTS))))
                .containsOnly(ErrorCode.INTERNAL_ERROR.name());
        assertThat(rows(user.get(SIMULATIONS).getBody().path("runs"), "number", "status"))
                .containsExactly("4 | INTERRUPTED", "3 | INTERRUPTED", "2 | INTERRUPTED", "1 | INTERRUPTED");
        assertThat(start(user, NORMAL_TRANSFER, DEFAULTS)
                        .getBody()
                        .path("detail")
                        .asString())
                .as("money of the run has moved, so the general advice to send the request again would be wrong")
                .isEqualTo(
                        "This run was interrupted before its result could be checked, so it has no verdict. Start a new"
                                + " one.");

        sabotage.undo();
        assertThat(run(NORMAL_TRANSFER, DEFAULTS).path("status").asString()).isEqualTo("PASSED");
    }

    /**
     * Keeps every transfer of these users waiting until the connection is closed. A transaction refers to the user who asked
     * for it, so it cannot be stored while somebody else has locked that user.
     */
    private static Connection holdTransfersOf(ApiUser... users) throws SQLException {
        Connection connection = POSTGRES.createConnection("");
        connection.setAutoCommit(false);
        PreparedStatement lock = connection.prepareStatement("select id from app_user where id = any (?) for update");
        lock.setArray(
                1,
                connection.createArrayOf(
                        "uuid", Stream.of(users).map(ApiUser::id).toArray()));
        lock.execute();
        return connection;
    }

    /** Empty wallets are not funded, so the first thing that has to wait is a transfer and not the start of the run. */
    private CompletableFuture<ResponseEntity<JsonNode>> startAndAwaitTransfers(ApiUser user) {
        CompletableFuture<ResponseEntity<JsonNode>> run = CompletableFuture.supplyAsync(
                () -> start(user, CONCURRENT_TRANSFERS, Map.of("startingBalance", 0)), Thread::startVirtualThread);
        await().until(() ->
                rows(user.get(SIMULATIONS).getBody().path("runs"), "status").equals(List.of("RUNNING")));
        return run;
    }

    private void updateWorkspace(String change) {
        jdbc.sql("update workspace set " + change + " where id = :id")
                .param("id", user.workspaceId())
                .update();
    }
}
