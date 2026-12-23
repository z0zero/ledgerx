package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.Scenario.Range;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ScenarioCatalogTest {

    @Test
    void offersEveryScenarioInAFixedOrder() {
        assertThat(ScenarioCatalog.all())
                .extracting(Scenario::id)
                .containsExactly(
                        ScenarioId.CONCURRENT_TRANSFERS,
                        ScenarioId.NORMAL_TRANSFER,
                        ScenarioId.INSUFFICIENT_BALANCE,
                        ScenarioId.DUPLICATE_REQUESTS,
                        ScenarioId.FAILED_TRANSACTION,
                        ScenarioId.UNAUTHORIZED_ACCESS,
                        ScenarioId.LEDGER_RECONCILIATION);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', nullValues = "-", textBlock = """
                    CONCURRENT_TRANSFERS  | Concurrent transfers  | What happens when two transfers compete for the same balance?   | 100000 | 80000 | 2  | UNIQUE_KEYS | -           | -     | -
                    NORMAL_TRANSFER       | Normal transfer       | What happens when a wallet has enough funds?                    | 100000 | 25000 | -  | -           | -           | -     | -
                    INSUFFICIENT_BALANCE  | Insufficient balance  | What happens when a wallet tries to spend more than it has?     | 50000  | 80000 | -  | -           | -           | -     | -
                    DUPLICATE_REQUESTS    | Duplicate requests    | What happens when the same payment is sent more than once?      | 100000 | 25000 | 5  | SHARED_KEY  | -           | -     | -
                    FAILED_TRANSACTION    | Failed transaction    | What happens when a transfer crashes halfway?                   | 100000 | 40000 | -  | -           | AFTER_DEBIT | false | -
                    UNAUTHORIZED_ACCESS   | Unauthorized access   | What happens when someone reaches for another user's wallet?    | 100000 | 50000 | -  | -           | -           | -     | -
                    LEDGER_RECONCILIATION | Ledger reconciliation | Do balances still match the books after heavy traffic?          | 100000 | 5000  | 20 | -           | -           | -     | 0
                    """, quoteCharacter = '"')
    void describesAScenarioWithItsDefaults(
            ScenarioId id,
            String title,
            String question,
            Long startingBalance,
            Long amount,
            Integer requestCount,
            IdempotencyMode idempotency,
            Stage faultStage,
            Boolean retryAfterFailure,
            Long driftAmount) {
        Scenario scenario = ScenarioCatalog.get(id);

        assertThat(scenario.title()).isEqualTo(title);
        assertThat(scenario.question()).isEqualTo(question);
        assertThat(scenario.defaults())
                .isEqualTo(new SimulationConfig(
                        startingBalance,
                        amount,
                        requestCount,
                        idempotency,
                        faultStage,
                        retryAfterFailure,
                        driftAmount));
    }

    @Test
    void offersOnlyWhatAScenarioUses() {
        Range requests = new Range(2, 50);
        assertThat(ScenarioCatalog.all()).allSatisfy(scenario -> {
            assertThat(scenario.limits().amount()).isEqualTo(new Range(1, 1_000_000_000));
            assertThat(scenario.limits().startingBalance().max()).isEqualTo(1_000_000_000);
        });
        assertThat(ScenarioCatalog.all())
                .filteredOn(scenario -> scenario.limits().requestCount() != null)
                .allSatisfy(
                        scenario -> assertThat(scenario.limits().requestCount()).isEqualTo(requests))
                .extracting(Scenario::id)
                .containsExactly(
                        ScenarioId.CONCURRENT_TRANSFERS,
                        ScenarioId.DUPLICATE_REQUESTS,
                        ScenarioId.LEDGER_RECONCILIATION);
        assertThat(ScenarioCatalog.all())
                .filteredOn(scenario -> scenario.limits().driftAmount() != null)
                .extracting(Scenario::id)
                .containsExactly(ScenarioId.LEDGER_RECONCILIATION);
        assertThat(ScenarioCatalog.all())
                .filteredOn(scenario -> !scenario.options().idempotency().isEmpty())
                .extracting(Scenario::id)
                .containsExactly(ScenarioId.DUPLICATE_REQUESTS);
        assertThat(ScenarioCatalog.all())
                .filteredOn(scenario -> !scenario.options().faultStage().isEmpty()
                        || scenario.options().retryAfterFailure())
                .extracting(Scenario::id)
                .containsExactly(ScenarioId.FAILED_TRANSACTION);
        assertThat(ScenarioCatalog.get(ScenarioId.DUPLICATE_REQUESTS).options().idempotency())
                .isEqualTo(List.of(IdempotencyMode.values()));
        assertThat(ScenarioCatalog.get(ScenarioId.FAILED_TRANSACTION).options().faultStage())
                .isEqualTo(List.of(Stage.values()));
    }
}
