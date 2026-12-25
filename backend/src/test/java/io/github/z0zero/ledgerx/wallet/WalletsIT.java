package io.github.z0zero.ledgerx.wallet;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

class WalletsIT extends IntegrationTest {

    private static final String WALLETS = "/api/v1/wallets";

    ApiUser user;

    @BeforeEach
    void createUser() {
        user = newUser();
    }

    @Test
    void aNewWalletIsEmpty() {
        ResponseEntity<JsonNode> response = user.post(WALLETS, Map.of("name", "  Savings "));

        JsonNode wallet = response.getBody();
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(response.getHeaders().getLocation())
                .hasPath(WALLETS + "/" + wallet.path("id").asString());
        assertThat(wallet.path("name").asString()).isEqualTo("Savings");
        assertThat(wallet.path("balance").asLong()).isZero();
        assertThat(wallet.path("currency").asString()).isEqualTo("IDR");
    }

    @Test
    void listsWalletsInOrderOfCreationWithTheirTotal() {
        user.openWallet("Daily", 30_000);
        user.openWallet("Savings", 70_000);

        JsonNode list = user.get(WALLETS).getBody();

        assertThat(list.path("wallets"))
                .extracting(wallet -> wallet.path("name").asString())
                .containsExactly("Daily", "Savings");
        assertThat(list.path("totalBalance").asLong()).isEqualTo(100_000);
    }

    @Test
    void namesAreUniqueIgnoringCase() {
        user.openWallet("Savings");

        assertThat(codeOf(user.post(WALLETS, Map.of("name", "SAVINGS")))).isEqualTo(ErrorCode.WALLET_NAME_TAKEN.name());
        assertThat(newUser().post(WALLETS, Map.of("name", "Savings")).getStatusCode())
                .isEqualTo(HttpStatus.CREATED);
    }

    @Test
    void theKelvinSignIsTheLetterKToTheDatabaseAndToTheApplication() {
        user.openWallet("k");

        assertThat(codeOf(user.post(WALLETS, Map.of("name", "\u212A")))).isEqualTo(ErrorCode.WALLET_NAME_TAKEN.name());
    }

    @Test
    void validatesNames() {
        assertThat(codeOf(user.post(WALLETS, Map.of("name", "   ")))).isEqualTo(ErrorCode.VALIDATION_FAILED.name());
        assertThat(codeOf(user.post(WALLETS, Map.of()))).isEqualTo(ErrorCode.VALIDATION_FAILED.name());
        assertThat(codeOf(user.post(WALLETS, Map.of("name", "x".repeat(41)))))
                .isEqualTo(ErrorCode.VALIDATION_FAILED.name());
        assertThat(codeOf(user.post(WALLETS, Map.of("name", "nul\0byte"))))
                .isEqualTo(ErrorCode.VALIDATION_FAILED.name());
    }

    @Test
    void theWalletLimitHoldsUnderConcurrentRequests() {
        List<ResponseEntity<JsonNode>> responses =
                Concurrently.run(30, index -> user.post(WALLETS, Map.of("name", "Wallet " + index)));

        assertThat(responses)
                .filteredOn(response -> response.getStatusCode() == HttpStatus.CREATED)
                .hasSize(20);
        assertThat(responses)
                .filteredOn(response -> response.getStatusCode() != HttpStatus.CREATED)
                .allMatch(response -> codeOf(response).equals(ErrorCode.WALLET_LIMIT_REACHED.name()));
        assertThat(user.get(WALLETS).getBody().path("wallets")).hasSize(20);
    }

    @Test
    void simultaneousRequestsForOneNameCreateOneWallet() {
        List<ResponseEntity<JsonNode>> responses =
                Concurrently.run(10, index -> user.post(WALLETS, Map.of("name", "Savings")));

        assertThat(responses)
                .filteredOn(response -> response.getStatusCode() == HttpStatus.CREATED)
                .hasSize(1);
        assertThat(responses)
                .filteredOn(response -> response.getStatusCode() != HttpStatus.CREATED)
                .allMatch(response -> codeOf(response).equals(ErrorCode.WALLET_NAME_TAKEN.name()));
    }

    /** The answer must not reveal whether a wallet with this id exists. */
    @Test
    void walletsOfOthersLookLikeWalletsThatDoNotExist() {
        UUID wallet = user.openWallet("Private", 10_000);
        ApiUser stranger = newUser();

        ResponseEntity<JsonNode> foreign = stranger.get(WALLETS + "/" + wallet);
        ResponseEntity<JsonNode> unknown = stranger.get(WALLETS + "/" + UUID.randomUUID());
        ResponseEntity<JsonNode> history = stranger.get(WALLETS + "/" + wallet + "/transactions");

        assertThat(List.of(foreign, unknown, history)).allSatisfy(response -> {
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
            assertThat(codeOf(response)).isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
            assertThat(response.getBody().path("detail").asString())
                    .isEqualTo("This wallet does not exist in your workspace.");
        });
    }

    @Test
    void theHistoryTellsBothSidesOfATransfer() {
        UUID source = user.openWallet("Source", 100_000);
        UUID destination = user.openWallet("Destination");
        user.transfer(source, destination, 30_000, "transfer-1");
        user.transfer(source, destination, 90_000, "transfer-2");

        JsonNode sent = history(source, "").path("items");
        JsonNode received = history(destination, "").path("items");

        assertThat(sent)
                .extracting(WalletsIT::summary)
                .containsExactly(
                        "OUT 90000 DECLINED Destination null",
                        "OUT 30000 POSTED Destination 70000",
                        "IN 100000 POSTED Virtual funding 100000");
        assertThat(received).extracting(WalletsIT::summary).containsExactly("IN 30000 POSTED Source 30000");
    }

    @Test
    void theHistoryIsPaged() {
        UUID source = user.openWallet("Source", 100_000);
        UUID destination = user.openWallet("Destination");
        for (int index = 1; index <= 4; index++) {
            user.transfer(source, destination, index, "transfer-" + index);
        }

        JsonNode secondPage = history(source, "?page=1&size=2");

        assertThat(secondPage.path("items"))
                .extracting(item -> item.path("amount").asLong())
                .containsExactly(2L, 1L);
        assertThat(secondPage.path("totalItems").asLong()).isEqualTo(5);
        assertThat(secondPage.path("totalPages").asInt()).isEqualTo(3);
        assertThat(codeOf(user.get(WALLETS + "/" + source + "/transactions?size=101")))
                .isEqualTo(ErrorCode.VALIDATION_FAILED.name());
    }

    private JsonNode history(UUID wallet, String query) {
        return user.get(WALLETS + "/" + wallet + "/transactions" + query).getBody();
    }

    private static String summary(JsonNode movement) {
        return "%s %d %s %s %s"
                .formatted(
                        movement.path("direction").asString(),
                        movement.path("amount").asLong(),
                        movement.path("status").asString(),
                        movement.path("counterparty").asString(),
                        movement.path("balanceAfter").isNull()
                                ? null
                                : movement.path("balanceAfter").asLong());
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
