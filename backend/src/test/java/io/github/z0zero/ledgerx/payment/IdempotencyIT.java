package io.github.z0zero.ledgerx.payment;

import static io.github.z0zero.ledgerx.testsupport.ApiUser.transferBody;
import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

class IdempotencyIT extends IntegrationTest {

    private static final String KEY = "payment-1";

    ApiUser user;
    UUID source;
    UUID destination;

    @BeforeEach
    void openWallets() {
        user = newUser(Scopes.WALLET, Scopes.SANDBOX_FAULT);
        source = user.openWallet("Source", 100_000);
        destination = user.openWallet("Destination");
    }

    @Test
    void aRepeatedTransferReturnsTheSameAnswerAndMovesNothing() {
        ResponseEntity<JsonNode> first = user.transfer(source, destination, 25_000, KEY);
        ResponseEntity<JsonNode> second = user.transfer(source, destination, 25_000, KEY);

        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(second.getBody()).isEqualTo(first.getBody());
        assertThat(isReplay(first)).isFalse();
        assertThat(isReplay(second)).isTrue();
        assertThat(user.balanceOf(source)).isEqualTo(75_000);
    }

    @Test
    void aRepeatedTopUpAddsMoneyOnce() {
        ResponseEntity<JsonNode> first = user.topUp(destination, 5_000, KEY);
        ResponseEntity<JsonNode> second = user.topUp(destination, 5_000, KEY);

        assertThat(second.getBody()).isEqualTo(first.getBody());
        assertThat(user.balanceOf(destination)).isEqualTo(5_000);
    }

    /** Otherwise a retry could suddenly succeed after the client was already told that the payment failed. */
    @Test
    void aDeclinedTransferStaysDeclinedEvenWhenMoneyArrivesLater() {
        ResponseEntity<JsonNode> first = user.transfer(source, destination, 150_000, KEY);
        user.topUp(source, 900_000, "more-money");
        ResponseEntity<JsonNode> second = user.transfer(source, destination, 150_000, KEY);

        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
        assertThat(second.getBody()).isEqualTo(first.getBody());
        assertThat(isReplay(second)).isTrue();
        assertThat(user.balanceOf(source)).isEqualTo(1_000_000);
    }

    @Test
    void aReusedKeyWithADifferentRequestIsRejected() {
        user.transfer(source, destination, 25_000, KEY);

        assertKeyReused(user.transfer(source, destination, 26_000, KEY));
        assertKeyReused(user.transfer(destination, source, 25_000, KEY));
        assertKeyReused(user.topUp(source, 25_000, KEY));
        assertThat(user.balanceOf(source)).isEqualTo(75_000);
        assertThat(user.balanceOf(destination)).isEqualTo(25_000);
    }

    @Test
    void keysOfDifferentUsersAreIndependent() {
        ApiUser other = newUser();
        UUID othersSource = other.openWallet("Source", 100_000);
        UUID othersDestination = other.openWallet("Destination");

        user.transfer(source, destination, 25_000, KEY);
        ResponseEntity<JsonNode> othersTransfer = other.transfer(othersSource, othersDestination, 40_000, KEY);

        assertThat(othersTransfer.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(isReplay(othersTransfer)).isFalse();
        assertThat(other.balanceOf(othersSource)).isEqualTo(60_000);
    }

    @Test
    void simultaneousDuplicatesMoveMoneyExactlyOnce() {
        List<ResponseEntity<JsonNode>> responses =
                Concurrently.run(50, index -> user.transfer(source, destination, 10_000, KEY));

        assertThat(responses).allMatch(response -> response.getStatusCode() == HttpStatus.CREATED);
        assertThat(responses).filteredOn(response -> !isReplay(response)).hasSize(1);
        assertThat(responses)
                .extracting(ResponseEntity::getBody)
                .containsOnly(responses.getFirst().getBody());
        assertThat(user.balanceOf(source)).isEqualTo(90_000);
        assertThat(transfersRecorded()).isEqualTo(1);
    }

    @Test
    void simultaneousDuplicatesOfADeclinedTransferAreRecordedOnce() {
        List<ResponseEntity<JsonNode>> responses =
                Concurrently.run(30, index -> user.transfer(source, destination, 100_001, KEY));

        assertThat(responses).allMatch(response -> response.getStatusCode() == HttpStatus.UNPROCESSABLE_CONTENT);
        assertThat(responses).filteredOn(response -> !isReplay(response)).hasSize(1);
        assertThat(transfersRecorded()).isEqualTo(1);
    }

    @Test
    void whenDifferentRequestsRaceForOneKeyExactlyOneWins() {
        List<ResponseEntity<JsonNode>> responses =
                Concurrently.run(30, index -> user.transfer(source, destination, 1_000 + index, KEY));

        List<ResponseEntity<JsonNode>> accepted = responses.stream()
                .filter(response -> response.getStatusCode() == HttpStatus.CREATED)
                .toList();
        assertThat(accepted).hasSize(1);
        assertThat(responses)
                .filteredOn(response -> !accepted.contains(response))
                .allSatisfy(IdempotencyIT::assertKeyReused);
        assertThat(user.balanceOf(source))
                .isEqualTo(
                        100_000 - accepted.getFirst().getBody().path("amount").asLong());
    }

    @ParameterizedTest
    @CsvSource({"AFTER_DEBIT, 1", "BEFORE_COMMIT, 2"})
    void aCrashRollsBackEverythingAndFreesTheKey(String stage, int entriesWritten) {
        ResponseEntity<JsonNode> crashed =
                user.post("/api/v1/transfers", transferBody(source, destination, 40_000), headers -> {
                    headers.set(ApiUser.IDEMPOTENCY_KEY, KEY);
                    headers.set("X-Sandbox-Fault", stage);
                });

        assertThat(codeOf(crashed)).isEqualTo(ErrorCode.INJECTED_FAULT.name());
        assertThat(crashed.getBody().path("entriesWritten").asInt()).isEqualTo(entriesWritten);
        assertThat(transfersRecorded()).isZero();
        assertThat(user.balanceOf(source)).isEqualTo(100_000);
        assertThat(user.balanceOf(destination)).isZero();

        ResponseEntity<JsonNode> retried = user.transfer(source, destination, 40_000, KEY);

        assertThat(retried.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(isReplay(retried)).isFalse();
        assertThat(user.balanceOf(source)).isEqualTo(60_000);
        assertThat(user.balanceOf(destination)).isEqualTo(40_000);
    }

    private long transfersRecorded() {
        return jdbc.sql("select count(*) from ledger_transaction where workspace_id = :id and type = 'TRANSFER'")
                .param("id", user.workspaceId())
                .query(Long.class)
                .single();
    }

    private static void assertKeyReused(ResponseEntity<JsonNode> response) {
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
        assertThat(codeOf(response)).isEqualTo(ErrorCode.IDEMPOTENCY_KEY_REUSED.name());
        assertThat(isReplay(response)).isFalse();
    }

    private static boolean isReplay(ResponseEntity<JsonNode> response) {
        return "true".equals(response.getHeaders().getFirst(PaymentController.REPLAYED_HEADER));
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
