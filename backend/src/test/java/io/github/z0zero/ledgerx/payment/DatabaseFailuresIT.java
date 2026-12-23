package io.github.z0zero.ledgerx.payment;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.sql.Connection;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

/** Whatever happens to the database, a payment that is sent again with the same key is carried out exactly once. */
class DatabaseFailuresIT extends IntegrationTest {

    @Autowired
    TransactionTemplate inTransaction;

    @Autowired
    JdbcTemplate connections;

    /**
     * The same PostgreSQL condition surfaces as different exceptions: the account lock is taken through JPA, the claim through
     * JDBC. Both must tell the client that it can simply try again.
     */
    @Test
    void givesUpWaitingWithARetryableAnswer() {
        ApiUser user = newUser();
        UUID source = user.openWallet("Source", 100_000);
        UUID lockedSource = user.openWallet("Locked source", 100_000);
        UUID destination = user.openWallet("Destination");

        List<ResponseEntity<JsonNode>> responses = inTransaction.execute(status -> {
            jdbc.sql("select id from ledger_account where id = :id for no key update")
                    .param("id", lockedSource)
                    .query(UUID.class)
                    .single();
            jdbc.sql("""
                            insert into idempotency_record
                                   (workspace_id, idempotency_key, request_hash, transaction_id, created_at)
                            values (:workspaceId, 'claimed-key', repeat('0', 64), gen_random_uuid(), now())
                            """).param("workspaceId", user.workspaceId()).update();
            status.setRollbackOnly();
            return Concurrently.run(
                    2,
                    index -> index == 0
                            ? user.transfer(lockedSource, destination, 1_000, "locked-account")
                            : user.transfer(source, destination, 1_000, "claimed-key"));
        });

        assertThat(responses).allSatisfy(response -> assertRetryable(response, "waiting for the same data"));
        assertThat(user.transfer(lockedSource, destination, 1_000, "locked-account")
                        .getStatusCode())
                .isEqualTo(HttpStatus.CREATED);
        assertThat(user.transfer(source, destination, 1_000, "claimed-key").getStatusCode())
                .isEqualTo(HttpStatus.CREATED);
        assertThat(user.balanceOf(destination)).isEqualTo(2_000);
    }

    /** What requests in progress experience when PostgreSQL restarts. */
    @Test
    void survivesALostConnection() {
        ApiUser user = newUser();
        UUID source = user.openWallet("Source", 100_000);
        UUID destination = user.openWallet("Destination");

        ResponseEntity<JsonNode> interrupted = inTransaction.execute(status -> {
            jdbc.sql("select id from ledger_account where id = :id for no key update")
                    .param("id", source)
                    .query(UUID.class)
                    .single();
            CompletableFuture<ResponseEntity<JsonNode>> transfer =
                    CompletableFuture.supplyAsync(() -> user.transfer(source, destination, 1_000, "interrupted"));
            jdbc.sql("select pg_terminate_backend(:session)")
                    .param("session", awaitSessionThatWaitsForThisTransaction())
                    .query(Boolean.class)
                    .single();
            return transfer.join();
        });

        assertRetryable(interrupted, "connection to the database was lost");
        assertThat(user.balanceOf(destination)).isZero();
        assertThat(user.transfer(source, destination, 1_000, "interrupted").getStatusCode())
                .isEqualTo(HttpStatus.CREATED);
        assertThat(user.balanceOf(destination)).isEqualTo(1_000);
    }

    /** Nobody closes the connections of a machine that has disappeared. Waiting for it would occupy the whole pool. */
    @Test
    void doesNotWaitForeverForASilentDatabase() {
        long longestStatement = jdbc.sql("select setting::bigint from pg_settings where name = 'statement_timeout'")
                .query(Long.class)
                .single();

        int longestSilence = connections.execute(Connection::getNetworkTimeout);

        assertThat((long) longestSilence).isBetween(longestStatement + 1, 2 * longestStatement);
    }

    private static void assertRetryable(ResponseEntity<JsonNode> response, String reason) {
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(response.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)).isEqualTo("1");
        assertThat(response.getBody().path("code").asString()).isEqualTo(ErrorCode.TEMPORARILY_UNAVAILABLE.name());
        assertThat(response.getBody().path("detail").asString()).contains(reason);
    }
}
