package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Answers.RETURNS_DEEP_STUBS;
import static org.mockito.Mockito.mock;

import io.github.z0zero.ledgerx.ledger.Reconciliation;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.RunWallet;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

class RunObserverIT extends IntegrationTest {

    /** No experiment can show this, because the database refuses such a balance whatever LedgerX does. */
    @Test
    void countsWalletsThatAreOrWereBelowZero() {
        ApiUser user = newUser();
        UUID source = user.openWallet("Source", 100_000);
        UUID destination = user.openWallet("Destination", 100_000);
        SimulationPlan plan = Samples.plan(ScenarioId.NORMAL_TRANSFER);
        StartedRun run = new StartedRun(
                UUID.randomUUID(),
                1,
                plan,
                Instant.now(),
                RunWallet.of(plan.source(), source, 100_000),
                RunWallet.of(plan.destination(), destination, 100_000),
                user.id(),
                List.of(user.workspaceId()));

        inUnprotectedCopyOfTheLedger(copy -> {
            assertThat(negativeWallets(copy, run)).isZero();

            copy.sql("update ledger_account set balance = -1 where id = :id")
                    .param("id", source)
                    .update();
            assertThat(negativeWallets(copy, run)).isEqualTo(1);

            copy.sql("update ledger_entry set balance_after = -1 where account_id = :id")
                    .param("id", destination)
                    .update();
            assertThat(negativeWallets(copy, run)).isEqualTo(2);
        });
    }

    private static int negativeWallets(JdbcClient jdbc, StartedRun run) {
        Reconciliation reconciliation = mock(RETURNS_DEEP_STUBS);
        return new RunObserver(jdbc, reconciliation).observe(run, List.of()).negativeWallets();
    }
}
