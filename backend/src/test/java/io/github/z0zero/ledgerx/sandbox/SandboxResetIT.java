package io.github.z0zero.ledgerx.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.sandbox.SandboxPermits.Permit;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

class SandboxResetIT extends IntegrationTest {

    @Autowired
    SandboxPermits permits;

    @Autowired
    WorkspaceService workspaces;

    @Autowired
    TransactionTemplate inTransaction;

    ApiUser user;
    UUID source;
    UUID destination;

    @BeforeEach
    void useTheSandbox() {
        user = newUser();
        source = user.openWallet("Savings", 100_000);
        destination = user.openWallet("Daily");
        user.transfer(source, destination, 30_000, "transfer-1");
        user.transfer(source, destination, 90_000, "transfer-2");
    }

    @Test
    void startsOverWithFreshWallets() {
        ResponseEntity<JsonNode> response = reset(user);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().path("wallets"))
                .extracting(wallet -> wallet.path("name").asString() + " "
                        + wallet.path("balance").asLong())
                .containsExactly("Wallet A 100000", "Wallet B 0");
        assertThat(response.getBody().path("totalBalance").asLong()).isEqualTo(100_000);
        assertThat(user.get("/api/v1/wallets").getBody()).isEqualTo(response.getBody());
        assertThat(user.get("/api/v1/activity").getBody().path("items"))
                .extracting(item -> item.path("title").asString() + ", "
                        + item.path("subject").asString())
                .containsExactly("Sandbox funding, Wallet A", "Wallet created, Wallet B", "Wallet created, Wallet A");
    }

    @Test
    void nothingFromBeforeCanBeReached() {
        String transaction = user.get("/api/v1/ledger/transactions")
                .getBody()
                .path("items")
                .path(0)
                .path("id")
                .asString();

        JsonNode fresh = reset(user).getBody().path("wallets").path(0).path("id");

        assertThat(codeOf(user.get("/api/v1/wallets/" + source))).isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
        assertThat(codeOf(user.topUp(source, 1_000, "top-up-old-wallet"))).isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
        assertThat(codeOf(user.transfer(UUID.fromString(fresh.asString()), destination, 1_000, "into-the-past")))
                .isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
        assertThat(codeOf(user.get("/api/v1/ledger/transactions/" + transaction)))
                .isEqualTo(ErrorCode.TRANSACTION_NOT_FOUND.name());
    }

    @Test
    void theOldLedgerIsArchivedUnchanged() {
        List<String> before = recordsOf(user.workspaceId());

        reset(user);

        assertThat(before)
                .as("3 accounts, 2 wallets, 3 transactions and 4 entries")
                .hasSize(12);
        assertThat(recordsOf(user.workspaceId())).isEqualTo(before);
        assertThat(jdbc.sql("select status from workspace where owner_id = :userId order by created_at")
                        .param("userId", user.id())
                        .query(String.class)
                        .list())
                .containsExactly("ARCHIVED", "ACTIVE");
    }

    @Test
    void isRefusedWhileASimulationRuns() {
        try (Permit simulation = permits.forUser(user.id())) {
            ResponseEntity<JsonNode> refused = reset(user);

            assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(codeOf(refused)).isEqualTo(ErrorCode.SIMULATION_IN_PROGRESS.name());
            assertThat(user.balanceOf(source)).isEqualTo(70_000);
            assertThat(reset(newUser()).getStatusCode())
                    .as("other users are not affected")
                    .isEqualTo(HttpStatus.OK);
        }

        assertThat(reset(user).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    /** A reset that waits for the database already keeps simulations and other resets away. */
    @Test
    void nothingElseStartsWhileTheResetIsNotCommitted() {
        CompletableFuture<ResponseEntity<JsonNode>> waiting = inTransaction.execute(status -> {
            jdbc.sql("select id from workspace where id = :id for update")
                    .param("id", user.workspaceId())
                    .query(UUID.class)
                    .single();
            CompletableFuture<ResponseEntity<JsonNode>> reset = CompletableFuture.supplyAsync(() -> reset(user));
            await().until(() -> permits.isBusy(user.id()));

            assertThat(codeOf(reset(user))).isEqualTo(ErrorCode.SIMULATION_IN_PROGRESS.name());
            assertThat(reset).isNotDone();
            return reset;
        });

        assertThat(waiting.join().getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(permits.isBusy(user.id())).isFalse();
    }

    @Test
    void aWalletThatIsCreatedMeanwhileEndsUpInTheNewWorkspace() {
        CompletableFuture<ResponseEntity<JsonNode>> creation = inTransaction.execute(status -> {
            workspaces.replace(user.id());
            CompletableFuture<ResponseEntity<JsonNode>> waiting =
                    CompletableFuture.supplyAsync(() -> user.post("/api/v1/wallets", Map.of("name", "Late")));
            await().until(this::somebodyWaitsForALock);
            return waiting;
        });

        assertThat(creation.join().getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(user.get("/api/v1/wallets").getBody().path("wallets"))
                .extracting(wallet -> wallet.path("name").asString())
                .containsExactly("Late");
    }

    @Test
    void needsThePermissionToUseTheSandbox() {
        assertThat(codeOf(reset(as(user, Scopes.WALLET)))).isEqualTo(ErrorCode.ACCESS_DENIED.name());
        assertThat(codeOf(reset(as(user, Scopes.WALLET, Scopes.SIMULATION)))).isEqualTo(ErrorCode.ACCESS_DENIED.name());
        assertThat(codeOf(reset(anonymous()))).isEqualTo(ErrorCode.UNAUTHENTICATED.name());
        assertThat(user.balanceOf(source)).isEqualTo(70_000);
    }

    private static ResponseEntity<JsonNode> reset(ApiUser user) {
        return user.post("/api/v1/sandbox/reset", Map.of());
    }

    private boolean somebodyWaitsForALock() {
        return jdbc.sql("select exists(select 1 from pg_locks where not granted)")
                .query(Boolean.class)
                .single();
    }

    /** Every row that belongs to the books of a workspace, including all columns. */
    private List<String> recordsOf(UUID workspaceId) {
        return Stream.of("ledger_account", "wallet", "ledger_transaction", "ledger_entry")
                .flatMap(table -> jdbc
                        .sql("select to_jsonb(t)::text from " + table + " t where workspace_id = :id order by id")
                        .param("id", workspaceId)
                        .query(String.class)
                        .list()
                        .stream())
                .toList();
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
