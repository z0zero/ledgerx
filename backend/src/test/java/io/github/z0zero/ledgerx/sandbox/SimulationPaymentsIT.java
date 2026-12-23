package io.github.z0zero.ledgerx.sandbox;

import static io.github.z0zero.ledgerx.testsupport.ApiUser.transferBody;
import static org.assertj.core.api.Assertions.assertThat;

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
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/** Payments between the wallets of a simulation run, which only the simulation engine may make. */
class SimulationPaymentsIT extends IntegrationTest {

    @Autowired
    Wallets wallets;

    @Autowired
    Accounts accounts;

    @Autowired
    PostingEngine engine;

    @Autowired
    TransactionTemplate inTransaction;

    ApiUser simulation;
    UUID source;
    UUID destination;

    @BeforeEach
    void prepareRun() {
        simulation = newUser(Scopes.WALLET, Scopes.SIMULATION);
        inTransaction.executeWithoutResult(status -> {
            UUID runId = insertRun();
            source = wallets.openForSimulation(simulation.workspaceId(), "Wallet A", runId, "Run 1")
                    .id();
            destination = wallets.openForSimulation(simulation.workspaceId(), "Wallet B", runId, "Run 1")
                    .id();
            engine.post(new PostingCommand(
                    Ids.next(),
                    simulation.workspaceId(),
                    TransactionType.TOP_UP,
                    accounts.fundingSource(simulation.workspaceId()),
                    source,
                    Money.of(100_000),
                    null,
                    runId,
                    simulation.id(),
                    "req_setup"));
        });
    }

    @ParameterizedTest
    @CsvSource({"AFTER_DEBIT, 1", "BEFORE_COMMIT, 2"})
    void aCrashRollsBackEverythingAndFreesTheKey(String stage, int entriesWritten) {
        ResponseEntity<JsonNode> crashed = transferWithFault(simulation, stage);

        assertThat(codeOf(crashed)).isEqualTo(ErrorCode.INJECTED_FAULT.name());
        assertThat(crashed.getBody().path("entriesWritten").asInt()).isEqualTo(entriesWritten);
        assertThat(transfersRecorded()).isZero();
        assertThat(simulation.balanceOf(source)).isEqualTo(100_000);
        assertThat(simulation.balanceOf(destination)).isZero();

        ResponseEntity<JsonNode> retried = simulation.transfer(source, destination, 40_000, "transfer-1");

        assertThat(retried.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(retried.getHeaders().getFirst("Idempotency-Replayed")).isNull();
        assertThat(simulation.balanceOf(source)).isEqualTo(60_000);
        assertThat(simulation.balanceOf(destination)).isEqualTo(40_000);
    }

    @Test
    void anUnknownFaultStageIsRefused() {
        assertThat(codeOf(transferWithFault(simulation, "SOMEWHERE"))).isEqualTo(ErrorCode.VALIDATION_FAILED.name());
        assertThat(transfersRecorded()).isZero();
    }

    @Test
    void transactionsCarryTheRunTheyBelongTo() {
        JsonNode transfer =
                simulation.transfer(source, destination, 40_000, "transfer-1").getBody();

        String runId = jdbc.sql("select id from simulation_run where workspace_id = :id")
                .param("id", simulation.workspaceId())
                .query(UUID.class)
                .single()
                .toString();
        assertThat(transfer.path("correlationId").asString()).isEqualTo(runId);
        assertThat(transfer.path("origin").asString()).isEqualTo("Run 1");
    }

    /** Otherwise a user could change the outcome of an experiment while it runs. */
    @Test
    void sessionsCannotUseTheWalletsOfASimulation() {
        ApiUser session = as(simulation, Scopes.WALLET, Scopes.SANDBOX);
        UUID ownWallet = session.openWallet("Own wallet", 50_000);

        assertThat(codeOf(session.topUp(source, 1, "top-up-run-wallet"))).isEqualTo(ErrorCode.SIMULATION_WALLET.name());
        assertThat(codeOf(session.transfer(source, destination, 1, "inside-the-run")))
                .isEqualTo(ErrorCode.SIMULATION_WALLET.name());
        assertThat(codeOf(session.transfer(source, ownWallet, 1, "out-of-the-run")))
                .isEqualTo(ErrorCode.SIMULATION_WALLET.name());
        assertThat(codeOf(session.transfer(ownWallet, destination, 1, "into-the-run")))
                .isEqualTo(ErrorCode.SIMULATION_WALLET.name());
        assertThat(session.balanceOf(source)).isEqualTo(100_000);
        assertThat(session.balanceOf(ownWallet)).isEqualTo(50_000);
    }

    @Test
    void theSimulationCannotUseTheWalletsOfTheUser() {
        ApiUser session = as(simulation, Scopes.WALLET);
        UUID ownWallet = session.openWallet("Own wallet", 50_000);
        UUID otherWallet = session.openWallet("Other wallet");

        assertThat(codeOf(simulation.transfer(ownWallet, otherWallet, 1, "between-own-wallets")))
                .isEqualTo(ErrorCode.SIMULATION_WALLET.name());
        assertThat(codeOf(simulation.transfer(ownWallet, destination, 1, "into-the-run")))
                .isEqualTo(ErrorCode.SIMULATION_WALLET.name());
        assertThat(session.balanceOf(ownWallet)).isEqualTo(50_000);
    }

    private ResponseEntity<JsonNode> transferWithFault(ApiUser user, String stage) {
        return user.post("/api/v1/transfers", transferBody(source, destination, 40_000), headers -> {
            headers.set(ApiUser.IDEMPOTENCY_KEY, "transfer-1");
            headers.set(FaultInjection.HEADER, stage);
        });
    }

    private UUID insertRun() {
        UUID runId = Ids.next();
        jdbc.sql("""
                        insert into simulation_run
                               (id, workspace_id, run_number, scenario, status, request_count, config, started_at)
                        values (:id, :workspace, 1, 'NORMAL_TRANSFER', 'RUNNING', 1, '{}', now())
                        """)
                .param("id", runId)
                .param("workspace", simulation.workspaceId())
                .update();
        return runId;
    }

    private long transfersRecorded() {
        return jdbc.sql("select count(*) from ledger_transaction where workspace_id = :id and type = 'TRANSFER'")
                .param("id", simulation.workspaceId())
                .query(Long.class)
                .single();
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
