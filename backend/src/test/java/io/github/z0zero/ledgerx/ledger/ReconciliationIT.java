package io.github.z0zero.ledgerx.ledger;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.ledger.ReconciliationReport.Check;
import io.github.z0zero.ledgerx.ledger.ReconciliationReport.CheckCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;

class ReconciliationIT extends IntegrationTest {

    @Autowired
    Reconciliation reconciliation;

    @Autowired
    TransactionTemplate inTransaction;

    ApiUser user;
    UUID source;
    UUID destination;

    @BeforeEach
    void openWallets() {
        user = newUser();
        source = user.openWallet("Source", 1_000_000);
        destination = user.openWallet("Destination", 1_000_000);
    }

    @Test
    void booksOfANewWorkspaceAreBalanced() {
        ReconciliationReport report = reconciliation.run(newUser().workspaceId());

        assertThat(report.balanced()).isTrue();
        assertThat(report.entriesChecked()).isZero();
    }

    @Test
    void detectsAStoredBalanceThatDoesNotMatchItsEntries() {
        ReconciliationReport report = inTransaction.execute(status -> {
            status.setRollbackOnly();
            jdbc.sql("update ledger_account set balance = balance + 5000 where id = :id")
                    .param("id", source)
                    .update();
            return reconciliation.run(user.workspaceId());
        });

        assertThat(report.balanced()).isFalse();
        assertThat(report.discrepancies()).singleElement().satisfies(discrepancy -> {
            assertThat(discrepancy.account().id()).isEqualTo(source);
            assertThat(discrepancy.storedBalance()).isEqualTo(1_005_000);
            assertThat(discrepancy.derivedBalance()).isEqualTo(1_000_000);
            assertThat(discrepancy.difference()).isEqualTo(5_000);
        });
        assertThat(results(report))
                .containsEntry(CheckCode.BALANCES_MATCH_ENTRIES, false)
                .containsEntry(CheckCode.BOOKS_CLOSED, false)
                .containsEntry(CheckCode.TRANSACTIONS_BALANCED, true)
                .containsEntry(CheckCode.NO_NEGATIVE_BALANCES, true);
        assertThat(reconciliation.run(user.workspaceId()).balanced()).isTrue();
    }

    @Test
    void detectsATransactionWithoutItsEntries() {
        ReconciliationReport report = inTransaction.execute(status -> {
            status.setRollbackOnly();
            jdbc.sql("""
                            insert into ledger_transaction
                                   (id, workspace_id, type, status, amount, currency, debit_account_id, credit_account_id,
                                    initiated_by, request_id, created_at)
                            values (gen_random_uuid(), :workspace, 'TRANSFER', 'POSTED', 10, 'IDR', :source, :destination,
                                    :user, 'req_test', now())
                            """)
                    .param("workspace", user.workspaceId())
                    .param("source", source)
                    .param("destination", destination)
                    .param("user", user.id())
                    .update();
            return reconciliation.run(user.workspaceId());
        });

        assertThat(results(report)).containsEntry(CheckCode.TRANSACTIONS_BALANCED, false);
    }

    /** Without a single snapshot, a transfer that commits between two queries would look like a discrepancy. */
    @Test
    void reportsNoFalseAlarmsWhileMoneyIsMoving() {
        List<Boolean> balanced = Concurrently.run(12, index -> {
            for (int round = 0; round < 15; round++) {
                if (index < 4) {
                    if (!reconciliation.run(user.workspaceId()).balanced()) {
                        return false;
                    }
                } else if (index % 2 == 0) {
                    user.transfer(source, destination, 1_000, "forth-" + index + "-" + round);
                } else {
                    user.transfer(destination, source, 1_000, "back-" + index + "-" + round);
                }
            }
            return true;
        });

        assertThat(balanced).containsOnly(true);
    }

    private static Map<CheckCode, Boolean> results(ReconciliationReport report) {
        return report.checks().stream().collect(Collectors.toMap(Check::code, Check::passed));
    }
}
