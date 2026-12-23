package io.github.z0zero.ledgerx.ledger;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.ledger.ReconciliationReport.Check;
import io.github.z0zero.ledgerx.ledger.ReconciliationReport.CheckCode;
import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;

class ReconciliationIT extends IntegrationTest {

    @Autowired
    Reconciliation reconciliation;

    @Autowired
    TransactionTemplate inTransaction;

    ApiUser user;
    RawLedger ledger;
    UUID source;
    UUID destination;

    @BeforeEach
    void openWallets() {
        user = newUser();
        ledger = new RawLedger(jdbc, user);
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
        assertOnlyFailure(
                CheckCode.TRANSACTIONS_BALANCED, () -> ledger.insertTransaction(Ids.next(), 10, source, destination));
    }

    /** All sums are correct, but the money went to another wallet than the transaction says. */
    @Test
    void detectsEntriesOnAnotherAccount() {
        UUID elsewhere = user.openWallet("Elsewhere");

        assertOnlyFailure(CheckCode.TRANSACTIONS_BALANCED, () -> {
            UUID transaction = Ids.next();
            ledger.insertTransaction(transaction, 10, source, destination);
            ledger.insertEntry(transaction, source, "DEBIT", 10, 999_990);
            ledger.insertEntry(transaction, elsewhere, "CREDIT", 10, 10);
            ledger.setBalance(source, 999_990);
            ledger.setBalance(elsewhere, 10);
        });
    }

    @Test
    void detectsARunningBalanceThatWasInterrupted() {
        assertOnlyFailure(CheckCode.BALANCES_MATCH_ENTRIES, () -> {
            UUID transaction = Ids.next();
            ledger.insertTransaction(transaction, 10, source, destination);
            ledger.insertEntry(transaction, source, "DEBIT", 10, 999_000);
            ledger.insertEntry(transaction, destination, "CREDIT", 10, 1_000_010);
            ledger.setBalance(source, 999_990);
            ledger.setBalance(destination, 1_000_010);
        });
    }

    /** Everything adds up, only the wallet has spent more than it had. */
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void detectsABalanceBelowZero(boolean isPaidBack) {
        inUnprotectedCopyOfTheLedger(copy -> {
            RawLedger unprotected = new RawLedger(copy, user);
            unprotected.insertTransfer(source, destination, 1_500_000, -500_000, 2_500_000);
            if (isPaidBack) {
                unprotected.insertTransfer(destination, source, 1_500_000, 1_000_000, 1_000_000);
            }

            assertThat(failures(new Reconciliation(copy, Clock.systemUTC()).run(user.workspaceId())))
                    .containsExactly(CheckCode.NO_NEGATIVE_BALANCES);
        });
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

    /** The triggers of the database would refuse these rows at the end of the transaction, so it is never committed. */
    private void assertOnlyFailure(CheckCode expected, Runnable writes) {
        ReconciliationReport report = inTransaction.execute(status -> {
            status.setRollbackOnly();
            writes.run();
            return reconciliation.run(user.workspaceId());
        });

        assertThat(report.balanced()).isFalse();
        assertThat(failures(report)).containsExactly(expected);
    }

    private static List<CheckCode> failures(ReconciliationReport report) {
        return report.checks().stream()
                .filter(check -> !check.passed())
                .map(Check::code)
                .toList();
    }

    private static Map<CheckCode, Boolean> results(ReconciliationReport report) {
        return report.checks().stream().collect(Collectors.toMap(Check::code, Check::passed));
    }
}
