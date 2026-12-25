package io.github.z0zero.ledgerx.sandbox.simulation;

import static io.github.z0zero.ledgerx.sandbox.simulation.TransferDirection.DESTINATION_TO_SOURCE;
import static io.github.z0zero.ledgerx.sandbox.simulation.TransferDirection.SOURCE_TO_DESTINATION;
import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedWallet.Owner;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedWallet.Role;
import org.junit.jupiter.api.Test;

class SimulationPreviewTest {

    @Test
    void groupsEqualRequestsIntoOneLane() {
        SimulationPreview preview = preview(
                ScenarioId.CONCURRENT_TRANSFERS, Samples.duplicates(100_000, 10_000, 50, IdempotencyMode.UNIQUE_KEYS));

        assertThat(preview.requestCount()).isEqualTo(50);
        assertThat(preview.lanes()).containsExactly(new Lane(SOURCE_TO_DESTINATION, 50, 10_000L));
        assertThat(preview.totalRequested()).isEqualTo(500_000);
        assertThat(preview.wallets())
                .containsExactly(
                        new PlannedWallet(Role.SOURCE, "Wallet A", Owner.YOU, 100_000),
                        new PlannedWallet(Role.DESTINATION, "Wallet B", Owner.YOU, 0));
    }

    @Test
    void separatesLanesByDirection() {
        SimulationPreview preview = preview(ScenarioId.LEDGER_RECONCILIATION, Samples.config(100_000, 5_000, 7));

        assertThat(preview.lanes())
                .containsExactly(
                        new Lane(SOURCE_TO_DESTINATION, 4, 5_000L), new Lane(DESTINATION_TO_SOURCE, 3, 5_000L));
        assertThat(preview.totalRequested()).isEqualTo(35_000);
        assertThat(preview.wallets()).extracting(PlannedWallet::balance).containsExactly(100_000L, 100_000L);
    }

    @Test
    void separatesLanesByAmount() {
        SimulationPreview preview = preview(
                ScenarioId.DUPLICATE_REQUESTS,
                Samples.duplicates(100_000, 25_000, 5, IdempotencyMode.SHARED_KEY_CHANGED_AMOUNT));

        assertThat(preview.lanes())
                .containsExactly(
                        new Lane(SOURCE_TO_DESTINATION, 1, 25_000L), new Lane(SOURCE_TO_DESTINATION, 4, 26_000L));
        assertThat(preview.totalRequested()).isEqualTo(129_000);
    }

    @Test
    void countsARetryAsAnotherRequest() {
        SimulationPreview preview =
                preview(ScenarioId.FAILED_TRANSACTION, Samples.crash(100_000, 40_000, Stage.AFTER_DEBIT, true));

        assertThat(preview.requestCount()).isEqualTo(2);
        assertThat(preview.lanes()).containsExactly(new Lane(SOURCE_TO_DESTINATION, 2, 40_000L));
        assertThat(preview.totalRequested()).isEqualTo(80_000);
    }

    @Test
    void readsHaveALaneWithoutAnAmount() {
        SimulationPreview preview = preview(ScenarioId.UNAUTHORIZED_ACCESS, Samples.config(100_000, 50_000));

        assertThat(preview.lanes())
                .containsExactly(new Lane(SOURCE_TO_DESTINATION, 2, null), new Lane(SOURCE_TO_DESTINATION, 3, 50_000L));
        assertThat(preview.totalRequested()).isEqualTo(150_000);
        assertThat(preview.wallets())
                .containsExactly(
                        new PlannedWallet(Role.SOURCE, "Private wallet", Owner.ANOTHER_USER, 100_000),
                        new PlannedWallet(Role.DESTINATION, "Wallet B", Owner.YOU, 0));
    }

    private static SimulationPreview preview(ScenarioId scenario, SimulationConfig config) {
        return SimulationPreview.of(Samples.plan(scenario, config));
    }
}
