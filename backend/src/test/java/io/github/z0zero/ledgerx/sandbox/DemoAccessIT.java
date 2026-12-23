package io.github.z0zero.ledgerx.sandbox;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.RequestId;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Browser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

class DemoAccessIT extends IntegrationTest {

    @Test
    void aVisitorFindsTwoWalletsAndTheHistoryOfTheirFunding() {
        Browser browser = new Browser(port);

        ResponseEntity<JsonNode> started = browser.startDemo();

        assertThat(started.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        JsonNode profile = started.getBody().path("user");
        assertThat(profile.path("displayName").asString()).isEqualTo("Demo user");
        assertThat(profile.path("email").isNull()).isTrue();
        assertThat(profile.path("kind").asString()).isEqualTo("DEMO");
        assertThat(browser.refresh().getBody().path("user")).isEqualTo(profile);

        ApiUser visitor = browser.user(started);
        assertThat(visitor.get("/api/v1/me").getBody()).isEqualTo(profile);
        JsonNode list = visitor.get("/api/v1/wallets").getBody();
        assertThat(list.path("wallets"))
                .extracting(wallet -> wallet.path("name").asString() + " "
                        + wallet.path("balance").asLong())
                .containsExactly("Wallet A 100000", "Wallet B 0");
        assertThat(list.path("totalBalance").asLong()).isEqualTo(100_000);
        assertThat(visitor.get("/api/v1/activity").getBody().path("items"))
                .extracting(item -> item.path("title").asString() + ", "
                        + item.path("subject").asString())
                .containsExactly("Sandbox funding, Wallet A", "Wallet created, Wallet B", "Wallet created, Wallet A");
    }

    /** The first wallet is not simply given a balance. Its money has a transaction, two entries and an idempotency key. */
    @Test
    void theFundingIsARegularPayment() {
        Browser browser = new Browser(port);
        ResponseEntity<JsonNode> started = browser.startDemo();
        ApiUser visitor = browser.user(started);

        JsonNode transactions = visitor.get("/api/v1/ledger/transactions").getBody();
        JsonNode funding = transactions.path("items").path(0);
        assertThat(transactions.path("totalItems").asInt()).isEqualTo(1);
        assertThat(funding.path("type").asString()).isEqualTo("TOP_UP");
        assertThat(funding.path("requestId").asString())
                .isEqualTo(started.getHeaders().getFirst(RequestId.HEADER));
        assertThat(funding.path("entries").size()).isEqualTo(2);
        assertThat(visitor.get("/api/v1/ledger/reconciliation")
                        .getBody()
                        .path("balanced")
                        .asBoolean())
                .isTrue();
        assertThat(jdbc.sql("""
                                select count(*)
                                  from idempotency_record r join workspace w on w.id = r.workspace_id
                                 where w.owner_id = :userId
                                """).param("userId", visitor.id()).query(Long.class).single())
                .isEqualTo(1);
    }

    @Test
    void visitorsCannotSeeEachOther() {
        Browser browser = new Browser(port);
        Browser otherBrowser = new Browser(port);
        ApiUser visitor = browser.user(browser.startDemo());
        ApiUser stranger = otherBrowser.user(otherBrowser.startDemo());

        JsonNode wallets = visitor.get("/api/v1/wallets").getBody().path("wallets");
        JsonNode transaction = visitor.get("/api/v1/ledger/transactions")
                .getBody()
                .path("items")
                .path(0);

        assertThat(stranger.id()).isNotEqualTo(visitor.id());
        assertThat(wallets).hasSize(2).allSatisfy(wallet -> {
            String path = "/api/v1/wallets/" + wallet.path("id").asString();
            assertThat(visitor.get(path).getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(codeOf(stranger.get(path))).isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
            assertThat(codeOf(stranger.get(path + "/transactions"))).isEqualTo(ErrorCode.WALLET_NOT_FOUND.name());
        });
        assertThat(codeOf(stranger.get(
                        "/api/v1/ledger/transactions/" + transaction.path("id").asString())))
                .isEqualTo(ErrorCode.TRANSACTION_NOT_FOUND.name());
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
