package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.RequestId;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * What the playground offers and says before anything happens. That a preview is right is proven by {@link SimulationsIT},
 * which compares it with the run.
 */
class SimulationPreviewIT extends SimulationIntegrationTest {

    private static final String PREVIEW = SIMULATIONS + "/preview";

    @Autowired
    JsonMapper json;

    @Test
    void offersEveryScenarioInOrder() {
        JsonNode scenarios = user.get("/api/v1/sandbox/scenarios").getBody().path("scenarios");

        assertThat(rows(scenarios, "id"))
                .containsExactlyElementsOf(
                        Stream.of(ScenarioId.values()).map(Enum::name).toList());
        assertThat(scenarios.path(3)).isEqualTo(json.readTree("""
                        {
                          "id": "DUPLICATE_REQUESTS",
                          "title": "Duplicate requests",
                          "question": "What happens when the same payment is sent more than once?",
                          "defaults": {
                            "startingBalance": 100000, "amount": 25000, "requestCount": 5, "idempotency": "SHARED_KEY",
                            "faultStage": null, "retryAfterFailure": null, "driftAmount": null
                          },
                          "limits": {
                            "startingBalance": {"min": 0, "max": 1000000000}, "amount": {"min": 1, "max": 1000000000},
                            "requestCount": {"min": 2, "max": 50}, "driftAmount": null
                          },
                          "options": {
                            "idempotency": ["SHARED_KEY", "SHARED_KEY_CHANGED_AMOUNT", "UNIQUE_KEYS"], "faultStage": [],
                            "retryAfterFailure": false
                          }
                        }
                        """));
    }

    @Test
    void showsTheRequestsAndHowTheyShouldEnd() {
        ResponseEntity<JsonNode> preview = user.post(PREVIEW, """
                {"scenario": "CONCURRENT_TRANSFERS", "config": {"requestCount": 50, "amount": 10000}}
                """);

        assertThat(preview.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(preview.getBody()).isEqualTo(json.readTree("""
                        {
                          "scenario": "CONCURRENT_TRANSFERS",
                          "config": {
                            "startingBalance": 100000, "amount": 10000, "requestCount": 50, "idempotency": "UNIQUE_KEYS",
                            "faultStage": null, "retryAfterFailure": null, "driftAmount": null
                          },
                          "requestCount": 50,
                          "lanes": [{"direction": "SOURCE_TO_DESTINATION", "count": 50, "amount": 10000}],
                          "totalRequested": 500000,
                          "wallets": [
                            {"role": "SOURCE", "name": "Wallet A", "owner": "YOU", "balance": 100000},
                            {"role": "DESTINATION", "name": "Wallet B", "owner": "YOU", "balance": 0}
                          ],
                          "expected": {
                            "determinable": true,
                            "basis": "Based on the starting balance.",
                            "counts": {
                              "completed": 10, "replayed": 0, "declined": 40, "rejected": 0, "blocked": 0, "rolledBack": 0
                            },
                            "finalBalances": {"source": 0, "destination": 100000}
                          }
                        }
                        """));
    }

    /** The opening balance of another user's wallet would not show up in the workspace, but it would carry the request id. */
    @ParameterizedTest
    @EnumSource
    void createsAndMovesNothing(ScenarioId scenario) {
        ResponseEntity<JsonNode> preview = user.post(PREVIEW, Map.of("scenario", scenario, "config", DEFAULTS));

        assertThat(preview.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(jdbc.sql("""
                                select (select count(*) from simulation_run where workspace_id = :workspaceId)
                                     + (select count(*) from wallet where workspace_id = :workspaceId)
                                     + (select count(*) from ledger_transaction where request_id = :requestId)
                                """)
                        .param("workspaceId", user.workspaceId())
                        .param("requestId", preview.getHeaders().getFirst(RequestId.HEADER))
                        .query(Long.class)
                        .single())
                .isZero();
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', quoteCharacter = '~', textBlock = """
                    LEDGER_RECONCILIATION | {"startingBalance": -1}                  | startingBalance   | Enter an amount between Rp0 and Rp1.000.000.000.
                    LEDGER_RECONCILIATION | {"startingBalance": 1000000001}          | startingBalance   | Enter an amount between Rp0 and Rp1.000.000.000.
                    UNAUTHORIZED_ACCESS   | {"startingBalance": 0}                   | startingBalance   | Enter an amount between Rp1 and Rp1.000.000.000.
                    LEDGER_RECONCILIATION | {"amount": 0}                            | amount            | Enter an amount between Rp1 and Rp1.000.000.000.
                    LEDGER_RECONCILIATION | {"amount": 1000000001}                   | amount            | Enter an amount between Rp1 and Rp1.000.000.000.
                    LEDGER_RECONCILIATION | {"requestCount": 1}                      | requestCount      | Choose between 2 and 50 requests.
                    LEDGER_RECONCILIATION | {"requestCount": 51}                     | requestCount      | Choose between 2 and 50 requests.
                    LEDGER_RECONCILIATION | {"driftAmount": -1}                      | driftAmount       | Enter an amount between Rp0 and Rp1.000.000.000.
                    LEDGER_RECONCILIATION | {"driftAmount": 1000000001}              | driftAmount       | Enter an amount between Rp0 and Rp1.000.000.000.
                    CONCURRENT_TRANSFERS  | {"idempotency": "SHARED_KEY"}            | idempotency       | This scenario always uses UNIQUE_KEYS.
                    NORMAL_TRANSFER       | {"requestCount": 2}                      | requestCount      | This scenario does not use this setting.
                    NORMAL_TRANSFER       | {"idempotency": "UNIQUE_KEYS"}           | idempotency       | This scenario does not use this setting.
                    NORMAL_TRANSFER       | {"faultStage": "AFTER_DEBIT"}            | faultStage        | This scenario does not use this setting.
                    NORMAL_TRANSFER       | {"retryAfterFailure": false}             | retryAfterFailure | This scenario does not use this setting.
                    NORMAL_TRANSFER       | {"driftAmount": 0}                       | driftAmount       | This scenario does not use this setting.
                    """)
    void namesTheSettingThatIsNotAllowed(ScenarioId scenario, String settings, String field, String message) {
        Object request = Map.of("scenario", scenario, "config", json.readTree(settings));

        assertThat(List.of(user.post(PREVIEW, request), user.post(SIMULATIONS, request)))
                .allSatisfy(response -> {
                    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(codeOf(response)).isEqualTo(ErrorCode.VALIDATION_FAILED.name());
                    assertThat(rows(response.getBody().path("errors"), "field", "message"))
                            .containsExactly("config." + field + " | " + message);
                });
        assertNothingRan();
    }

    @Test
    void namesEverythingThatIsMissingOrWrongAtOnce() {
        assertThat(rows(user.post(SIMULATIONS, "{}").getBody().path("errors"), "field"))
                .containsExactlyInAnyOrder("scenario", "config");
        assertThat(rows(user.post(SIMULATIONS, """
                                        {"scenario": "CONCURRENT_TRANSFERS",
                                         "config": {"startingBalance": -1, "amount": 0, "requestCount": 51, "driftAmount": 1}}
                                        """).getBody().path("errors"), "field"))
                .containsExactlyInAnyOrder(
                        "config.startingBalance", "config.amount", "config.requestCount", "config.driftAmount");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', quoteCharacter = '~', textBlock = """
                    {"scenario": "BANK_RUN", "config": {}}
                    {"scenario": "NORMAL_TRANSFER", "config": {"currency": "IDR"}}
                    {"scenario": "NORMAL_TRANSFER", "config": {"amount": "a lot"}}
                    {"scenario": "NORMAL_TRANSFER", "config": {"amount": 0.5}}
                    {"scenario": "DUPLICATE_REQUESTS", "config": {"idempotency": "SOMETIMES"}}
                    {"scenario": "FAILED_TRANSACTION", "config": {"faultStage": "NEVER"}}
                    """)
    void refusesWhatItDoesNotUnderstand(String request) {
        assertThat(List.of(user.post(PREVIEW, request), user.post(SIMULATIONS, request)))
                .allSatisfy(response -> {
                    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(codeOf(response)).isEqualTo(ErrorCode.MALFORMED_REQUEST.name());
                });
        assertNothingRan();
    }

    @Test
    void isOnlyForSandboxSessions() {
        Object request = Map.of("scenario", ScenarioId.NORMAL_TRANSFER, "config", DEFAULTS);

        assertThat(List.of(PREVIEW, SIMULATIONS)).allSatisfy(path -> {
            assertThat(codeOf(as(user, Scopes.WALLET).post(path, request))).isEqualTo(ErrorCode.ACCESS_DENIED.name());
            assertThat(codeOf(anonymous().post(path, request))).isEqualTo(ErrorCode.UNAUTHENTICATED.name());
        });
        assertNothingRan();
    }

    private void assertNothingRan() {
        assertThat(jdbc.sql("select count(*) from simulation_run where workspace_id = :workspaceId")
                        .param("workspaceId", user.workspaceId())
                        .query(Long.class)
                        .single())
                .isZero();
    }
}
