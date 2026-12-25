package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import tools.jackson.databind.JsonNode;

class RequestFactoryTest {

    private static final String CLAIMS = "{\"iss\":\"ledgerx\",\"sub\":\"caller\",\"scope\":\"wallet simulation\"}";
    private static final String ACCESS_TOKEN = "header." + base64(CLAIMS) + ".signature";

    @Test
    void writesATransfer() {
        StartedRun run = Samples.started(Samples.plan(ScenarioId.NORMAL_TRANSFER));

        PreparedRequest request = prepare(run).getFirst();

        assertThat(request.http().method()).isEqualTo("POST");
        assertThat(request.http().uri()).isEqualTo(URI.create("http://127.0.0.1:8080/api/v1/transfers"));
        assertThat(request.http().timeout()).contains(Duration.ofSeconds(15));
        assertThat(request.http().headers().map().keySet())
                .containsExactlyInAnyOrder("Authorization", "Content-Type", "Idempotency-Key");
        assertThat(request.http().headers().firstValue("Authorization")).contains("Bearer " + ACCESS_TOKEN);
        assertThat(request.shown().method()).isEqualTo("POST");
        assertThat(request.shown().path()).isEqualTo("/api/v1/transfers");
        assertThat(request.shown().body())
                .isEqualTo("{\"sourceWalletId\":\"%s\",\"destinationWalletId\":\"%s\",\"amount\":25000}"
                        .formatted(run.source().id(), run.destination().id()));
    }

    @Test
    void swapsTheWalletsForTheOtherDirection() {
        StartedRun run = Samples.started(Samples.plan(ScenarioId.LEDGER_RECONCILIATION, Samples.config(10, 1, 2)));

        List<PreparedRequest> requests = prepare(run);

        assertThat(bodyOf(requests.getFirst()).path("sourceWalletId").asString())
                .isEqualTo(run.source().id().toString());
        assertThat(bodyOf(requests.getLast()).path("sourceWalletId").asString())
                .isEqualTo(run.destination().id().toString());
        assertThat(bodyOf(requests.getLast()).path("destinationWalletId").asString())
                .isEqualTo(run.source().id().toString());
    }

    @Test
    void sharesAKeyExactlyWhereThePlanSaysSo() {
        assertThat(keysOf(IdempotencyMode.SHARED_KEY)).hasSize(5);
        assertThat(Set.copyOf(keysOf(IdempotencyMode.SHARED_KEY))).hasSize(1);
        assertThat(Set.copyOf(keysOf(IdempotencyMode.SHARED_KEY_CHANGED_AMOUNT)))
                .hasSize(1);
        assertThat(Set.copyOf(keysOf(IdempotencyMode.UNIQUE_KEYS))).hasSize(5);
    }

    @Test
    void neverUsesAKeyOfAnotherRun() {
        StartedRun run = Samples.started(Samples.plan(ScenarioId.NORMAL_TRANSFER));

        assertThat(keyOf(prepare(run).getFirst()))
                .isNotEqualTo(keyOf(prepare(run).getFirst()));
    }

    @ParameterizedTest
    @EnumSource
    void asksForACrashOnlyOnce(Stage stage) {
        List<PreparedRequest> requests = prepare(Samples.started(
                Samples.plan(ScenarioId.FAILED_TRANSACTION, Samples.crash(100_000, 40_000, stage, true))));

        assertThat(requests).hasSize(2);
        assertThat(requests.getFirst().http().headers().firstValue("X-Sandbox-Fault"))
                .contains(stage.name());
        assertThat(requests.getLast().http().headers().firstValue("X-Sandbox-Fault"))
                .isEmpty();
        assertThat(keyOf(requests.getLast())).isEqualTo(keyOf(requests.getFirst()));
        assertThat(requests.getLast().shown().body())
                .isEqualTo(requests.getFirst().shown().body());
    }

    @Test
    void reachesForTheWalletOfSomebodyElse() {
        StartedRun run = Samples.started(Samples.plan(ScenarioId.UNAUTHORIZED_ACCESS));

        List<PreparedRequest> attempts = prepare(run);

        String wallet = "/api/v1/wallets/" + run.source().id();
        assertThat(attempts)
                .extracting(attempt ->
                        attempt.http().method() + " " + attempt.shown().path())
                .containsExactly(
                        "GET " + wallet,
                        "GET " + wallet + "/transactions",
                        "POST /api/v1/transfers",
                        "POST /api/v1/transfers",
                        "POST /api/v1/transfers");
        assertThat(attempts.get(0).http().headers().firstValue("Authorization")).contains("Bearer " + ACCESS_TOKEN);
        assertThat(attempts.get(0).shown().body()).isNull();
        assertThat(attempts.get(2).http().headers().firstValue("Authorization")).contains("Bearer " + ACCESS_TOKEN);
        assertThat(attempts.get(3).http().headers().firstValue("Authorization")).isEmpty();
        assertThat(attempts.get(4).http().headers().firstValue("Authorization"))
                .contains("Bearer " + ForgedToken.claiming(run.sourceOwnerId(), ACCESS_TOKEN, Samples.JSON));
        assertThat(attempts.subList(2, 5))
                .extracting(attempt -> bodyOf(attempt).path("sourceWalletId").asString())
                .containsOnly(run.source().id().toString());
    }

    /** What is shown is also what is stored, so this is where tokens have to disappear. */
    @ParameterizedTest
    @EnumSource
    void neverShowsAToken(ScenarioId scenario) {
        assertThat(prepare(Samples.started(Samples.plan(scenario)))).allSatisfy(request -> {
            assertThat(request.shown().toString()).doesNotContain("signature", base64(CLAIMS));
            assertThat(request.shown().headers())
                    .filteredOn(header -> header.name().equals("Authorization"))
                    .extracting(HttpHeader::value)
                    .allMatch("Bearer ••••••"::equals);
        });
    }

    @Test
    void forgesATokenByChangingOnlyItsSubject() {
        UUID victim = UUID.randomUUID();

        String[] parts =
                ForgedToken.claiming(victim, ACCESS_TOKEN, Samples.JSON).split("\\.");

        assertThat(parts).hasSize(3);
        assertThat(parts[0]).isEqualTo("header");
        assertThat(new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8))
                .isEqualTo(CLAIMS.replace("caller", victim.toString()));
        assertThat(parts[2]).isEqualTo("signature");
    }

    private static List<PreparedRequest> prepare(StartedRun run) {
        return new RequestFactory(URI.create("http://127.0.0.1:8080"), run, ACCESS_TOKEN, Samples.JSON)
                .prepareAll().stream().flatMap(List::stream).toList();
    }

    private static List<String> keysOf(IdempotencyMode mode) {
        SimulationPlan plan = Samples.plan(ScenarioId.DUPLICATE_REQUESTS, Samples.duplicates(100_000, 25_000, 5, mode));
        return prepare(Samples.started(plan)).stream()
                .map(RequestFactoryTest::keyOf)
                .toList();
    }

    private static String keyOf(PreparedRequest request) {
        return request.http().headers().firstValue("Idempotency-Key").orElseThrow();
    }

    private static JsonNode bodyOf(PreparedRequest request) {
        return Samples.JSON.readTree(request.shown().body());
    }

    private static String base64(String text) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(text.getBytes(StandardCharsets.UTF_8));
    }
}
