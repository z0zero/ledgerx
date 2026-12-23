package io.github.z0zero.ledgerx.ledger;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

class LedgerApiIT extends IntegrationTest {

    private static final String TRANSACTIONS = "/api/v1/ledger/transactions";

    ApiUser user;
    UUID source;
    UUID destination;

    @BeforeEach
    void moveSomeMoney() {
        user = newUser();
        source = user.openWallet("Source", 100_000);
        destination = user.openWallet("Destination");
        user.post(
                "/api/v1/transfers",
                Map.of(
                        "sourceWalletId",
                        source,
                        "destinationWalletId",
                        destination,
                        "amount",
                        30_000,
                        "note",
                        "Lunch 100% paid"),
                "transfer-1");
        user.transfer(source, destination, 90_000, "transfer-2");
    }

    @Test
    void listsTransactionsNewestFirst() {
        assertThat(amountsOf("")).containsExactly(90_000L, 30_000L, 100_000L);
    }

    @Test
    void filtersByTypeStatusAndAccount() {
        assertThat(amountsOf("?type=TOP_UP")).containsExactly(100_000L);
        assertThat(amountsOf("?status=DECLINED")).containsExactly(90_000L);
        assertThat(amountsOf("?type=TRANSFER&status=POSTED")).containsExactly(30_000L);
        assertThat(amountsOf("?accountId=" + destination)).containsExactly(90_000L, 30_000L);
        assertThat(amountsOf("?source=SIMULATIONS")).isEmpty();
        assertThat(amountsOf("?source=WALLETS")).hasSize(3);
        assertThat(amountsOf("?runId=" + UUID.randomUUID())).isEmpty();
    }

    @Test
    void searchesIdsAndNotesLiterally() {
        JsonNode transfer = search("?type=TRANSFER&status=POSTED").path("items").path(0);

        assertThat(amountsOf("?query=" + transfer.path("id").asString())).containsExactly(30_000L);
        assertThat(amountsOf("?query=" + transfer.path("requestId").asString().toUpperCase()))
                .containsExactly(30_000L);
        assertThat(amountsOf("?query=lunch")).containsExactly(30_000L);
        assertThat(amountsOf("?query=_unch"))
                .as("an underscore is not a wildcard")
                .isEmpty();
        assertThat(search("?query=\0").path("code").asString()).isEqualTo(ErrorCode.VALIDATION_FAILED.name());
    }

    @Test
    void pagesThroughTheLedger() {
        JsonNode page = search("?page=1&size=2");

        assertThat(page.path("items")).hasSize(1);
        assertThat(page.path("totalItems").asLong()).isEqualTo(3);
        assertThat(page.path("totalPages").asInt()).isEqualTo(2);
    }

    @Test
    void transactionsOfOthersAreNotFound() {
        String id = search("").path("items").path(0).path("id").asString();
        ApiUser stranger = newUser();

        ResponseEntity<JsonNode> response = stranger.get(TRANSACTIONS + "/" + id);

        assertThat(response.getBody().path("code").asString()).isEqualTo(ErrorCode.TRANSACTION_NOT_FOUND.name());
        assertThat(stranger.get(TRANSACTIONS).getBody().path("totalItems").asLong())
                .isZero();
        assertThat(stranger.get(TRANSACTIONS + "?query=" + id)
                        .getBody()
                        .path("totalItems")
                        .asLong())
                .isZero();
    }

    @Test
    void reconcilesTheWorkspaceOfTheCaller() {
        JsonNode report = user.get("/api/v1/ledger/reconciliation").getBody();

        assertThat(report.path("balanced").asBoolean()).isTrue();
        assertThat(report.path("accountsChecked").asInt()).isEqualTo(3);
        assertThat(report.path("transactionsChecked").asInt()).isEqualTo(3);
        assertThat(report.path("entriesChecked").asInt()).isEqualTo(4);
        assertThat(report.path("totalDebits").asLong()).isEqualTo(130_000);
        assertThat(report.path("totalCredits").asLong()).isEqualTo(130_000);
        assertThat(report.path("walletBalances").asLong()).isEqualTo(100_000);
        assertThat(report.path("fundingBalance").asLong()).isEqualTo(100_000);
        assertThat(report.path("discrepancies")).isEmpty();
    }

    private JsonNode search(String query) {
        return user.get(TRANSACTIONS + query).getBody();
    }

    private Iterable<Long> amountsOf(String query) {
        return search(query)
                .path("items")
                .valueStream()
                .map(transaction -> transaction.path("amount").asLong())
                .toList();
    }
}
