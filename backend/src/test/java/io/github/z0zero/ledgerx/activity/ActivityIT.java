package io.github.z0zero.ledgerx.activity;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class ActivityIT extends IntegrationTest {

    @Test
    void mergesWalletsAndTransactionsNewestFirst() {
        ApiUser user = newUser();
        UUID source = user.openWallet("Wallet A", 100_000);
        UUID destination = user.openWallet("Wallet B");
        user.transfer(source, destination, 80_000, "transfer-1");
        user.transfer(source, destination, 80_000, "transfer-2");

        JsonNode items = user.get("/api/v1/activity").getBody().path("items");

        assertThat(items)
                .extracting(item -> "%s | %s | %s | %s"
                        .formatted(
                                item.path("title").asString(),
                                item.path("subject").asString(),
                                item.path("amount").isNull()
                                        ? null
                                        : item.path("amount").asLong(),
                                item.path("status").isNull()
                                        ? null
                                        : item.path("status").asString()))
                .containsExactly(
                        "Transfer | Wallet A to Wallet B | 80000 | DECLINED",
                        "Transfer | Wallet A to Wallet B | 80000 | POSTED",
                        "Wallet created | Wallet B | null | null",
                        "Sandbox funding | Wallet A | 100000 | POSTED",
                        "Wallet created | Wallet A | null | null");
        assertThat(items.path(2).path("walletId").asString()).isEqualTo(destination.toString());
        assertThat(items.path(0).path("transactionId").isNull()).isFalse();
    }

    @Test
    void returnsNoMoreItemsThanAskedFor() {
        ApiUser user = newUser();
        user.openWallet("Wallet A", 1_000);
        user.openWallet("Wallet B", 1_000);

        assertThat(user.get("/api/v1/activity?limit=3").getBody().path("items")).hasSize(3);
    }

    @Test
    void neverShowsTheActivityOfOthers() {
        newUser().openWallet("Private", 1_000);

        assertThat(newUser().get("/api/v1/activity").getBody().path("items")).isEmpty();
    }
}
