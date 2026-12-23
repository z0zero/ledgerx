package io.github.z0zero.ledgerx.payment;

import static io.github.z0zero.ledgerx.testsupport.ApiUser.transferBody;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

class PaymentsIT extends IntegrationTest {

    ApiUser user;
    UUID source;
    UUID destination;

    @BeforeEach
    void openWallets() {
        user = newUser();
        source = user.openWallet("Source", 100_000);
        destination = user.openWallet("Destination");
    }

    @Test
    void transfersMoneyAndReturnsTheLedgerTransaction() {
        ResponseEntity<JsonNode> response = user.transfer(source, destination, 80_000, "transfer-1");

        JsonNode transaction = response.getBody();
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(response.getHeaders().getLocation())
                .hasPath("/api/v1/ledger/transactions/" + transaction.path("id").asString());
        assertThat(transaction.path("status").asString()).isEqualTo("POSTED");
        assertThat(transaction.path("requestId").asString())
                .isEqualTo(response.getHeaders().getFirst("X-Request-Id"));
        assertThat(transaction.path("entries"))
                .extracting(
                        entry -> entry.path("direction").asString(),
                        entry -> entry.path("balanceBefore").asLong(),
                        entry -> entry.path("balanceAfter").asLong())
                .containsExactly(tuple("DEBIT", 100_000L, 20_000L), tuple("CREDIT", 0L, 80_000L));
        assertThat(user.balanceOf(source)).isEqualTo(20_000);
        assertThat(user.balanceOf(destination)).isEqualTo(80_000);
    }

    @Test
    void declinesATransferThatIsNotCovered() {
        ResponseEntity<JsonNode> response = user.transfer(source, destination, 100_001, "transfer-1");

        JsonNode problem = response.getBody();
        assertThat(codeOf(response)).isEqualTo(ErrorCode.INSUFFICIENT_FUNDS.name());
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
        assertThat(problem.path("detail").asString())
                .isEqualTo("Only Rp100.000 was available for this Rp100.001 transfer.");
        assertThat(problem.path("requested").asLong()).isEqualTo(100_001);
        assertThat(problem.path("available").asLong()).isEqualTo(100_000);
        assertThat(user.balanceOf(source)).isEqualTo(100_000);
        assertThat(user.balanceOf(destination)).isZero();

        JsonNode recorded = user.get("/api/v1/ledger/transactions/"
                        + problem.path("transactionId").asString())
                .getBody();
        assertThat(recorded.path("status").asString()).isEqualTo("DECLINED");
        assertThat(recorded.path("entries")).isEmpty();
    }

    @Test
    void refusesATransferToTheSameWallet() {
        assertThat(codeOf(user.transfer(source, source, 1, "transfer-1")))
                .isEqualTo(ErrorCode.SAME_WALLET_TRANSFER.name());
    }

    @Test
    void requiresAnIdempotencyKey() {
        assertThat(codeOf(user.post("/api/v1/transfers", transferBody(source, destination, 1))))
                .isEqualTo(ErrorCode.IDEMPOTENCY_KEY_REQUIRED.name());
        assertThat(codeOf(user.topUp(source, 1, "short"))).isEqualTo(ErrorCode.IDEMPOTENCY_KEY_REQUIRED.name());
    }

    /** A financial API must refuse numbers it cannot represent exactly instead of rounding them. */
    @ParameterizedTest
    @ValueSource(
            strings = {
                "10000.5",
                "10000.0",
                "1e4",
                "\"10000\"",
                "true",
                "[10000]",
                "99999999999999999999",
                "0",
                "-1",
                "1000000001",
                "null"
            })
    void rejectsAmountsThatAreNotWholeRupiahWithinTheLimits(String amount) {
        String body = """
                {"sourceWalletId": "%s", "destinationWalletId": "%s", "amount": %s}
                """.formatted(source, destination, amount);

        ResponseEntity<JsonNode> response = user.post("/api/v1/transfers", body, "transfer-1");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(codeOf(response)).isIn(ErrorCode.MALFORMED_REQUEST.name(), ErrorCode.VALIDATION_FAILED.name());
        assertThat(user.balanceOf(source)).isEqualTo(100_000);
        assertThat(claimsOf(user)).isEqualTo(1);
    }

    /** One of them could be a mistake that decides how much money moves. */
    @ParameterizedTest
    @ValueSource(strings = {"\"ammount\": 2", "\"amount\": 2"})
    void rejectsUnknownAndRepeatedProperties(String property) {
        String body = """
                {"sourceWalletId": "%s", "destinationWalletId": "%s", "amount": 1, %s}
                """.formatted(source, destination, property);

        assertThat(codeOf(user.post("/api/v1/transfers", body, "transfer-1")))
                .isEqualTo(ErrorCode.MALFORMED_REQUEST.name());
    }

    @ParameterizedTest
    @ValueSource(strings = {"\\u0000", "two\\nlines", "two\\u0085lines", "two\\u2028lines", "\\ud800"})
    void rejectsNotesThatPostgreSqlCannotStoreOrThatBreakTheLayout(String note) {
        String body = """
                {"sourceWalletId": "%s", "destinationWalletId": "%s", "amount": 1, "note": "%s"}
                """.formatted(source, destination, note);

        assertThat(codeOf(user.post("/api/v1/transfers", body, "transfer-1")))
                .isEqualTo(ErrorCode.VALIDATION_FAILED.name());
    }

    @Test
    void acceptsNotesInAnyLanguage() {
        String note = "Makan siang di café 食堂 🍜";
        Map<String, Object> body = new HashMap<>(transferBody(source, destination, 1));
        body.put("note", note);

        ResponseEntity<JsonNode> response = user.post("/api/v1/transfers", body, "transfer-1");

        assertThat(response.getBody().path("note").asString()).isEqualTo(note);
    }

    @Test
    void refusesOversizedBodies() {
        ResponseEntity<JsonNode> response =
                user.post("/api/v1/transfers", "{\"note\": \"" + "x".repeat(2 * 1024 * 1024) + "\"}", "transfer-1");

        assertThat(codeOf(response)).isEqualTo(ErrorCode.MALFORMED_REQUEST.name());
    }

    @Test
    void namesTheInvalidFields() {
        ResponseEntity<JsonNode> response = user.transfer(source, destination, 0, "transfer-1");

        assertThat(response.getBody().path("errors"))
                .extracting(error -> error.path("field").asString())
                .containsExactly("amount");
    }

    @Test
    void strangersCanNeitherTakeNorReceiveNorTopUp() {
        ApiUser stranger = newUser();
        UUID strangersWallet = stranger.openWallet("Stranger", 50_000);

        assertThat(codeOf(stranger.transfer(source, strangersWallet, 1, "steal-money")))
                .isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
        assertThat(codeOf(stranger.transfer(strangersWallet, destination, 1, "push-money")))
                .isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
        assertThat(codeOf(stranger.topUp(source, 1, "fund-foreign"))).isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
        assertThat(codeOf(stranger.transfer(UUID.randomUUID(), strangersWallet, 1, "unknown-wallet")))
                .isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());

        assertThat(user.balanceOf(source)).isEqualTo(100_000);
        assertThat(stranger.balanceOf(strangersWallet)).isEqualTo(50_000);
        assertThat(claimsOf(stranger)).as("refused requests claim no key").isEqualTo(1);
    }

    @Test
    void ordinarySessionsCannotInjectFaults() {
        ResponseEntity<JsonNode> response =
                user.post("/api/v1/transfers", transferBody(source, destination, 1), headers -> {
                    headers.set(ApiUser.IDEMPOTENCY_KEY, "transfer-1");
                    headers.set("X-Sandbox-Fault", "AFTER_DEBIT");
                });

        assertThat(codeOf(response)).isEqualTo(ErrorCode.ACCESS_DENIED.name());
        assertThat(user.balanceOf(source)).isEqualTo(100_000);
    }

    private long claimsOf(ApiUser owner) {
        return jdbc.sql("select count(*) from idempotency_record where workspace_id = :id")
                .param("id", owner.workspaceId())
                .query(Long.class)
                .single();
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
