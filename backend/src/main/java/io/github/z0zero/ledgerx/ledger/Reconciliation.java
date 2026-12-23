package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.ledger.ReconciliationReport.Check;
import io.github.z0zero.ledgerx.ledger.ReconciliationReport.CheckCode;
import io.github.z0zero.ledgerx.ledger.ReconciliationReport.Discrepancy;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.function.ToLongFunction;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Derives every balance from the ledger entries again and compares the result with what is stored. */
@Service
public class Reconciliation {

    private final JdbcClient jdbc;
    private final Clock clock;

    Reconciliation(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    private record AccountTotals(
            AccountRef account,
            long storedBalance,
            long entries,
            long debits,
            long credits,
            long lowestBalance,
            boolean continuous) {

        long derivedBalance() {
            return account.kind().increasesWith(Direction.DEBIT) ? debits - credits : credits - debits;
        }

        boolean neverNegative() {
            return storedBalance >= 0 && lowestBalance >= 0 && derivedBalance() >= 0;
        }
    }

    private record TransactionTotals(long all, long balanced) {}

    /** Reads one consistent snapshot, so transfers that commit in the meantime cannot look like discrepancies. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ReconciliationReport run(UUID workspaceId) {
        long startedAt = System.nanoTime();
        List<AccountTotals> accounts = readAccounts(workspaceId);
        TransactionTotals transactions = readTransactions(workspaceId);

        List<Discrepancy> discrepancies = accounts.stream()
                .filter(totals -> totals.storedBalance() != totals.derivedBalance())
                .map(totals -> new Discrepancy(
                        totals.account(),
                        totals.storedBalance(),
                        totals.derivedBalance(),
                        totals.storedBalance() - totals.derivedBalance()))
                .toList();
        long debits = sum(accounts, AccountTotals::debits);
        long credits = sum(accounts, AccountTotals::credits);
        long wallets = sum(ofKind(accounts, AccountKind.WALLET), AccountTotals::storedBalance);
        long funding = sum(ofKind(accounts, AccountKind.FUNDING_SOURCE), AccountTotals::storedBalance);

        List<Check> checks = List.of(
                new Check(CheckCode.TRANSACTIONS_BALANCED, transactions.balanced() == transactions.all()),
                new Check(
                        CheckCode.BALANCES_MATCH_ENTRIES,
                        discrepancies.isEmpty() && accounts.stream().allMatch(AccountTotals::continuous)),
                new Check(CheckCode.BOOKS_CLOSED, debits == credits && wallets == funding),
                new Check(CheckCode.NO_NEGATIVE_BALANCES, accounts.stream().allMatch(AccountTotals::neverNegative)));
        return new ReconciliationReport(
                checks.stream().allMatch(Check::passed),
                clock.instant(),
                Duration.ofNanos(System.nanoTime() - startedAt).toMillis(),
                accounts.size(),
                transactions.all(),
                sum(accounts, AccountTotals::entries),
                debits,
                credits,
                wallets,
                funding,
                checks,
                discrepancies);
    }

    private List<AccountTotals> readAccounts(UUID workspaceId) {
        return jdbc.sql("""
                        select a.id, a.name, a.kind, a.balance,
                               count(e.id) as entries,
                               coalesce(sum(e.amount) filter (where e.direction = 'DEBIT'), 0) as debits,
                               coalesce(sum(e.amount) filter (where e.direction = 'CREDIT'), 0) as credits,
                               coalesce(min(e.balance_after), 0) as lowest_balance,
                               coalesce(bool_and(e.balance_after = e.derived_balance), true) as continuous
                          from ledger_account a
                          left join (select entry.*,
                                            sum(balance_change(owner.kind, entry.direction, entry.amount))
                                                over (partition by entry.account_id order by entry.id) as derived_balance
                                       from ledger_entry entry
                                       join ledger_account owner on owner.id = entry.account_id
                                      where owner.workspace_id = :workspaceId) e on e.account_id = a.id
                         where a.workspace_id = :workspaceId
                         group by a.id
                         order by a.created_at, a.id
                        """)
                .param("workspaceId", workspaceId)
                .query((row, index) -> new AccountTotals(
                        new AccountRef(
                                row.getObject("id", UUID.class),
                                row.getString("name"),
                                AccountKind.valueOf(row.getString("kind"))),
                        row.getLong("balance"),
                        row.getLong("entries"),
                        row.getLong("debits"),
                        row.getLong("credits"),
                        row.getLong("lowest_balance"),
                        row.getBoolean("continuous")))
                .list();
    }

    private TransactionTotals readTransactions(UUID workspaceId) {
        return jdbc.sql("""
                        select count(*) as all_transactions,
                               count(*) filter (where
                                   (status = 'POSTED' and entries = 2 and debits = amount and credits = amount)
                                   or (status = 'DECLINED' and entries = 0)) as balanced_transactions
                          from (select t.status, t.amount,
                                       count(e.id) as entries,
                                       sum(e.amount) filter (
                                           where e.direction = 'DEBIT' and e.account_id = t.debit_account_id) as debits,
                                       sum(e.amount) filter (
                                           where e.direction = 'CREDIT' and e.account_id = t.credit_account_id) as credits
                                  from ledger_transaction t
                                  left join ledger_entry e on e.transaction_id = t.id
                                 where t.workspace_id = :workspaceId
                                 group by t.id) checked
                        """)
                .param("workspaceId", workspaceId)
                .query((row, index) ->
                        new TransactionTotals(row.getLong("all_transactions"), row.getLong("balanced_transactions")))
                .single();
    }

    private static List<AccountTotals> ofKind(List<AccountTotals> accounts, AccountKind kind) {
        return accounts.stream()
                .filter(totals -> totals.account().kind() == kind)
                .toList();
    }

    private static long sum(List<AccountTotals> accounts, ToLongFunction<AccountTotals> value) {
        return accounts.stream().mapToLong(value).sum();
    }
}
