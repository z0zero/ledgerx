package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import io.github.z0zero.ledgerx.testsupport.RunsSimulations;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

/** Runs experiments like the playground does, over HTTP, and asks the database what really happened. */
@RunsSimulations
abstract class SimulationIntegrationTest extends IntegrationTest {

    static final String SIMULATIONS = "/api/v1/sandbox/simulations";
    static final Map<String, Object> DEFAULTS = Map.of();

    ApiUser user;

    @BeforeEach
    void enterTheSandbox() {
        user = newUser();
    }

    JsonNode run(ScenarioId scenario, Object config) {
        return run(user, scenario, config);
    }

    /** Runs an experiment to its end, whatever its verdict is. */
    static JsonNode run(ApiUser user, ScenarioId scenario, Object config) {
        ResponseEntity<JsonNode> response = start(user, scenario, config);
        assertThat(response.getStatusCode()).as("%s", response.getBody()).isEqualTo(HttpStatus.CREATED);
        return response.getBody();
    }

    static ResponseEntity<JsonNode> start(ApiUser user, ScenarioId scenario, Object config) {
        return user.post(SIMULATIONS, Map.of("scenario", scenario, "config", config));
    }

    static UUID idOf(JsonNode node) {
        return UUID.fromString(node.path("id").asString());
    }

    static UUID source(JsonNode run) {
        return idOf(run.path("wallets").path(0));
    }

    static UUID destination(JsonNode run) {
        return idOf(run.path("wallets").path(1));
    }

    /** Checks the stored balance of a wallet as well as the sum of its ledger entries. */
    void assertBalance(UUID wallet, long expected) {
        assertThat(jdbc.sql("""
                                select a.balance,
                                       (select coalesce(sum(case e.direction when 'CREDIT' then e.amount else -e.amount end), 0)
                                          from ledger_entry e
                                         where e.account_id = a.id) as sum_of_entries
                                  from ledger_account a
                                 where a.id = :id
                                """)
                        .param("id", wallet)
                        .query((row, index) -> List.of(row.getLong("balance"), row.getLong("sum_of_entries")))
                        .single())
                .containsExactly(expected, expected);
    }

    /** One line for every element with its named fields, so that a whole list can be compared at a glance. */
    static List<String> rows(JsonNode list, String... fields) {
        return list.valueStream()
                .map(element -> Stream.of(fields)
                        .map(field -> textOf(element.path(field)))
                        .collect(Collectors.joining(" | ")))
                .toList();
    }

    private static String textOf(JsonNode value) {
        return value.isString() ? value.asString() : value.toString();
    }

    static List<String> failedChecks(JsonNode run) {
        return run.path("checks")
                .valueStream()
                .filter(check -> check.path("passed").isBoolean()
                        && !check.path("passed").asBoolean())
                .map(check -> check.path("code").asString())
                .toList();
    }

    static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
