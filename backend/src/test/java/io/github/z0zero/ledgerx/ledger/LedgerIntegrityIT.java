package io.github.z0zero.ledgerx.ledger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL has to protect the books on its own. These tests bypass the posting engine and write rows directly, the way a
 * faulty release or a careless operator would.
 */
class LedgerIntegrityIT extends IntegrationTest {

    @Autowired
    TransactionTemplate inTransaction;

    ApiUser user;
    UUID source;
    UUID destination;
    UUID transactionId;

    @BeforeEach
    void openWallets() {
        user = newUser();
        source = user.openWallet("Source", 100);
        destination = user.openWallet("Destination");
        transactionId = Ids.next();
    }

    @Nested
    class DoubleEntry {

        @Test
        void acceptsACompleteTransaction() {
            inTransaction.executeWithoutResult(status -> insertCompleteTransfer());

            assertThat(user.balanceOf(source)).isEqualTo(90);
            assertThat(user.balanceOf(destination)).isEqualTo(10);
        }

        @Test
        void rejectsAPostedTransactionWithoutEntries() {
            assertRejected("is not balanced", () -> insertTransaction(transactionId, 10, source, destination));
        }

        @Test
        void rejectsAOneSidedTransaction() {
            assertRejected("is not balanced", () -> {
                insertTransaction(transactionId, 10, source, destination);
                insertEntry(transactionId, source, "DEBIT", 10, 90);
                setBalance(source, 90);
            });
        }

        @Test
        void rejectsUnequalDebitAndCredit() {
            assertRejected("is not balanced", () -> {
                insertTransaction(transactionId, 10, source, destination);
                insertEntry(transactionId, source, "DEBIT", 10, 90);
                insertEntry(transactionId, destination, "CREDIT", 11, 11);
                setBalance(source, 90);
                setBalance(destination, 11);
            });
        }

        @Test
        void rejectsLaterEntriesOnAnEarlierTransaction() {
            UUID funding = jdbc.sql("select id from ledger_transaction where workspace_id = :id")
                    .param("id", user.workspaceId())
                    .query(UUID.class)
                    .single();

            assertRejected("is not balanced", () -> {
                insertEntry(funding, destination, "CREDIT", 5, 5);
                setBalance(destination, 5);
            });
        }

        @Test
        void rejectsAccountsOfAnotherWorkspace() {
            UUID foreignWallet = newUser().openWallet("Foreign");

            assertRejected(
                    "ledger_transaction_credit_account_fk",
                    () -> insertTransaction(transactionId, 10, source, foreignWallet));
        }

        @Test
        void rejectsAnIdempotencyClaimWithoutATransaction() {
            assertRejected(
                    "idempotency_record_transaction_fk",
                    () -> jdbc.sql("""
                            insert into idempotency_record
                                   (workspace_id, idempotency_key, request_hash, transaction_id, created_at)
                            values (:workspace, 'orphaned-key', repeat('0', 64), :transaction, now())
                            """)
                            .param("workspace", user.workspaceId())
                            .param("transaction", transactionId)
                            .update());
        }
    }

    @Nested
    class Balances {

        @Test
        void rejectsABalanceChangeWithoutAnEntry() {
            assertRejected("does not match its ledger entries", () -> setBalance(source, 105));
        }

        @Test
        void rejectsEntriesWithoutTheBalanceChange() {
            assertRejected("does not match its ledger entries", () -> {
                insertTransaction(transactionId, 10, source, destination);
                insertEntry(transactionId, source, "DEBIT", 10, 90);
                insertEntry(transactionId, destination, "CREDIT", 10, 10);
            });
        }

        @Test
        void rejectsAnEntryThatDoesNotContinueTheRunningBalance() {
            assertRejected("does not continue the running balance", () -> {
                insertTransaction(transactionId, 10, source, destination);
                insertEntry(transactionId, source, "DEBIT", 10, 95);
                insertEntry(transactionId, destination, "CREDIT", 10, 10);
                setBalance(source, 95);
                setBalance(destination, 10);
            });
        }

        @Test
        void rejectsANegativeBalance() {
            assertRejected("ledger_account_balance_in_range", () -> setBalance(source, -1));
        }

        @Test
        void rejectsAnAccountThatIsOpenedWithMoney() {
            assertRejected(
                    "does not match its ledger entries",
                    () -> jdbc.sql("""
                            insert into ledger_account (id, workspace_id, kind, name, currency, balance, created_at)
                            values (:id, :workspace, 'WALLET', 'Rich', 'IDR', 50, now())
                            """)
                            .param("id", Ids.next())
                            .param("workspace", user.workspaceId())
                            .update());
        }

        /**
         * A writer that forgets to lock the account reads a stale balance. Its entry gets a lower id than the entry of a
         * correct transfer that commits first, so looking only at the preceding entry would not reveal the double spend.
         */
        @Test
        void rejectsADoubleSpendByAWriterThatForgotToLock() {
            UUID thirdWallet = user.openWallet("Third");

            assertRejected("was written behind a later entry", () -> {
                insertTransaction(transactionId, 80, source, thirdWallet);
                insertEntry(transactionId, source, "DEBIT", 80, 20);

                assertThat(CompletableFuture.supplyAsync(
                                        () -> user.transfer(source, destination, 80, "correct-transfer"))
                                .join()
                                .getStatusCode())
                        .isEqualTo(HttpStatus.CREATED);

                setBalance(source, 20);
                insertEntry(transactionId, thirdWallet, "CREDIT", 80, 80);
                setBalance(thirdWallet, 80);
            });

            assertThat(user.balanceOf(source)).isEqualTo(20);
            assertThat(user.balanceOf(destination)).isEqualTo(80);
            assertThat(user.balanceOf(thirdWallet)).isZero();
        }
    }

    /** An old snapshot does not show what others have committed, so the checks could not be relied on. */
    @ParameterizedTest
    @EnumSource(names = {"REPEATABLE_READ", "SERIALIZABLE"})
    void rejectsWritersWithAnOldSnapshot(Isolation isolation) {
        TransactionTemplate withOldSnapshot = new TransactionTemplate(inTransaction.getTransactionManager());
        withOldSnapshot.setIsolationLevel(isolation.value());

        assertThatThrownBy(() -> withOldSnapshot.executeWithoutResult(status -> insertCompleteTransfer()))
                .rootCause()
                .hasMessageContaining("only be changed at isolation level READ COMMITTED");
    }

    @Nested
    class AppendOnly {

        @ParameterizedTest
        @ValueSource(
                strings = {
                    "update ledger_entry set amount = 1",
                    "delete from ledger_entry",
                    "update ledger_transaction set amount = 1",
                    "delete from ledger_transaction",
                    "delete from idempotency_record",
                    "truncate ledger_entry",
                    "update ledger_account set name = 'Renamed'",
                    "delete from ledger_account",
                    "insert into ledger_entry (id) overriding system value values (1)",
                    "alter table ledger_entry disable trigger all",
                    "create table shadow (id int)",
                    "create temporary table ledger_entry (id int)"
                })
        void theApplicationHasNoPrivilegeToRewriteHistory(String statement) {
            assertThatThrownBy(() -> jdbc.sql(statement).update())
                    .rootCause()
                    .hasMessageMatching("(?s).*(permission denied|must be owner).*");
        }

        /** Even the owner of the tables, whose credentials only the migrations use, cannot change them by accident. */
        @ParameterizedTest
        @ValueSource(
                strings = {
                    "update ledger_entry set amount = 1",
                    "delete from ledger_entry",
                    "truncate ledger_entry cascade",
                    "update ledger_transaction set amount = 1",
                    "delete from idempotency_record"
                })
        void triggersStopTheOwnerToo(String statement) {
            JdbcClient owner = JdbcClient.create(
                    new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()));

            assertThatThrownBy(() -> owner.sql(statement).update())
                    .rootCause()
                    .hasMessageContaining("Ledger records are append-only");
        }
    }

    private void assertRejected(String reason, Runnable writes) {
        assertThatThrownBy(() -> inTransaction.executeWithoutResult(status -> writes.run()))
                .rootCause()
                .hasMessageContaining(reason);
    }

    private void insertCompleteTransfer() {
        insertTransaction(transactionId, 10, source, destination);
        insertEntry(transactionId, source, "DEBIT", 10, 90);
        insertEntry(transactionId, destination, "CREDIT", 10, 10);
        setBalance(source, 90);
        setBalance(destination, 10);
    }

    private void insertTransaction(UUID id, long amount, UUID debitAccount, UUID creditAccount) {
        jdbc.sql("""
                        insert into ledger_transaction
                               (id, workspace_id, type, status, amount, currency, debit_account_id, credit_account_id,
                                initiated_by, request_id, created_at)
                        values (:id, :workspace, 'TRANSFER', 'POSTED', :amount, 'IDR', :debit, :credit, :user, 'req_test', now())
                        """)
                .param("id", id)
                .param("workspace", user.workspaceId())
                .param("amount", amount)
                .param("debit", debitAccount)
                .param("credit", creditAccount)
                .param("user", user.id())
                .update();
    }

    private void insertEntry(UUID transaction, UUID account, String direction, long amount, long balanceAfter) {
        jdbc.sql("""
                        insert into ledger_entry
                               (workspace_id, transaction_id, account_id, direction, amount, balance_after, created_at)
                        values (:workspace, :transaction, :account, :direction, :amount, :balanceAfter, now())
                        """)
                .param("workspace", user.workspaceId())
                .param("transaction", transaction)
                .param("account", account)
                .param("direction", direction)
                .param("amount", amount)
                .param("balanceAfter", balanceAfter)
                .update();
    }

    private void setBalance(UUID account, long balance) {
        jdbc.sql("update ledger_account set balance = :balance where id = :id")
                .param("balance", balance)
                .param("id", account)
                .update();
    }
}
