package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Writes the rows of the ledger one by one, without the posting engine and its guarantees. */
record RawLedger(JdbcClient jdbc, ApiUser user) {

    void insertTransaction(UUID id, long amount, UUID debitAccount, UUID creditAccount) {
        insertTransaction(id, TransactionType.TRANSFER, amount, debitAccount, creditAccount);
    }

    void insertTransaction(UUID id, TransactionType type, long amount, UUID debitAccount, UUID creditAccount) {
        jdbc.sql("""
                        insert into ledger_transaction
                               (id, workspace_id, type, status, amount, currency, debit_account_id, credit_account_id,
                                initiated_by, request_id, created_at)
                        values (:id, :workspace, :type, 'POSTED', :amount, 'IDR', :debit, :credit, :user, 'req_test', now())
                        """)
                .param("id", id)
                .param("workspace", user.workspaceId())
                .param("type", type.name())
                .param("amount", amount)
                .param("debit", debitAccount)
                .param("credit", creditAccount)
                .param("user", user.id())
                .update();
    }

    void insertEntry(UUID transaction, UUID account, String direction, long amount, long balanceAfter) {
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

    /** A posted transfer with everything that belongs to it. */
    void insertTransfer(UUID source, UUID destination, long amount, long sourceAfter, long destinationAfter) {
        UUID id = Ids.next();
        insertTransaction(id, amount, source, destination);
        insertEntry(id, source, "DEBIT", amount, sourceAfter);
        insertEntry(id, destination, "CREDIT", amount, destinationAfter);
        setBalance(source, sourceAfter);
        setBalance(destination, destinationAfter);
    }

    void setBalance(UUID account, long balance) {
        jdbc.sql("update ledger_account set balance = :balance where id = :id")
                .param("balance", balance)
                .param("id", account)
                .update();
    }
}
