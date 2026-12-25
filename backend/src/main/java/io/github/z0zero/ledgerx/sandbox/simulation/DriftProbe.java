package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.Reconciliation;
import io.github.z0zero.ledgerx.ledger.ReconciliationReport;
import io.github.z0zero.ledgerx.ledger.ReconciliationReport.Discrepancy;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.Drift;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.RunWallet;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** Falsifies a stored balance in a transaction that never commits, to see whether reconciliation notices it. */
@Component
@ConditionalOnSandbox
class DriftProbe {

    private final JdbcClient jdbc;
    private final Reconciliation reconciliation;
    private final RunObserver observer;
    private final TransactionTemplate transaction;

    DriftProbe(
            JdbcClient jdbc,
            Reconciliation reconciliation,
            RunObserver observer,
            PlatformTransactionManager transactionManager) {
        this.jdbc = jdbc;
        this.reconciliation = reconciliation;
        this.observer = observer;
        this.transaction = new TransactionTemplate(transactionManager);
        // Reconciliation joins this transaction and relies on its isolation level.
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    }

    Drift inject(UUID workspaceId, RunWallet wallet, long amount) {
        long balance = observer.balanceOf(wallet.id());
        ReconciliationReport report = transaction.execute(status -> {
            status.setRollbackOnly();
            jdbc.sql("update ledger_account set balance = balance + :amount where id = :id")
                    .param("amount", amount)
                    .param("id", wallet.id())
                    .update();
            return reconciliation.run(workspaceId);
        });
        long difference = report.discrepancies().stream()
                .filter(discrepancy -> discrepancy.account().id().equals(wallet.id()))
                .mapToLong(Discrepancy::difference)
                .sum();
        return new Drift(
                wallet.name(),
                amount,
                !report.balanced() && difference != 0,
                difference,
                observer.balanceOf(wallet.id()) == balance);
    }
}
