package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.AccountKind;
import io.github.z0zero.ledgerx.ledger.AccountRef;
import io.github.z0zero.ledgerx.ledger.Direction;
import io.github.z0zero.ledgerx.ledger.LedgerEntry;
import io.github.z0zero.ledgerx.ledger.Reconciliation;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Looks into the database after a run, with its own queries instead of those that the API uses for its answers. */
@Component
@ConditionalOnSandbox
class RunObserver {

    /**
     * Transfers normally carry the id of the run. Searching for the ids of the requests as well finds money that moved where
     * nothing should have moved, such as out of the wallet of another user.
     */
    private static final String TRANSFERS_OF_RUN = """
              from ledger_transaction t
             where t.workspace_id in (:workspaceIds)
               and t.type = 'TRANSFER'
               and (t.correlation_id = :runId or t.request_id = any (:requestIds))
            """;

    private final JdbcClient jdbc;
    private final Reconciliation reconciliation;

    RunObserver(JdbcClient jdbc, Reconciliation reconciliation) {
        this.jdbc = jdbc;
        this.reconciliation = reconciliation;
    }

    long balanceOf(UUID walletId) {
        return jdbc.sql("select balance from ledger_account where id = :id")
                .param("id", walletId)
                .query(Long.class)
                .single();
    }

    /** Reads everything in one snapshot, so a transfer that is still going on cannot appear in one place and miss in another. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    LedgerObservation observe(StartedRun run, List<String> requestIds) {
        return new LedgerObservation(
                new FinalBalances(
                        balanceOf(run.source().id()),
                        balanceOf(run.destination().id())),
                transfers(run, requestIds),
                negativeWallets(run),
                run.workspaceIds().stream()
                        .allMatch(workspaceId -> reconciliation.run(workspaceId).balanced()));
    }

    private List<RecordedTransfer> transfers(StartedRun run, List<String> requestIds) {
        Map<String, Object> parameters = Map.of(
                "workspaceIds", run.workspaceIds(),
                "runId", run.id(),
                "requestIds", requestIds.toArray(String[]::new));
        Map<UUID, List<LedgerEntry>> entries = new HashMap<>();
        jdbc.sql("""
                        select e.transaction_id, e.id, e.direction, e.amount, e.balance_after,
                               a.id as account_id, a.name, a.kind
                          from ledger_entry e
                          join ledger_account a on a.id = e.account_id
                         where e.transaction_id in (select t.id
                        """ + TRANSFERS_OF_RUN + ") order by e.id").params(parameters).query(row -> {
            entries.computeIfAbsent(row.getObject("transaction_id", UUID.class), id -> new ArrayList<>())
                    .add(toEntry(row));
        });
        return jdbc.sql("select t.id, t.request_id, t.created_at, t.amount, t.available_balance"
                        + TRANSFERS_OF_RUN
                        + " order by t.created_at, t.id")
                .params(parameters)
                .query((row, index) -> {
                    UUID id = row.getObject("id", UUID.class);
                    return new RecordedTransfer(
                            id,
                            row.getString("request_id"),
                            row.getObject("created_at", OffsetDateTime.class).toInstant(),
                            row.getLong("amount"),
                            row.getObject("available_balance", Long.class),
                            entries.getOrDefault(id, List.of()));
                })
                .list();
    }

    private static LedgerEntry toEntry(ResultSet row) throws SQLException {
        AccountKind kind = AccountKind.valueOf(row.getString("kind"));
        Direction direction = Direction.valueOf(row.getString("direction"));
        long amount = row.getLong("amount");
        long balanceAfter = row.getLong("balance_after");
        return new LedgerEntry(
                row.getLong("id"),
                new AccountRef(row.getObject("account_id", UUID.class), row.getString("name"), kind),
                direction,
                amount,
                kind.increasesWith(direction) ? balanceAfter - amount : balanceAfter + amount,
                balanceAfter);
    }

    private int negativeWallets(StartedRun run) {
        return jdbc.sql("""
                        select count(*)
                          from ledger_account a
                         where a.id in (:walletIds)
                           and (a.balance < 0
                                or exists (select 1 from ledger_entry e where e.account_id = a.id and e.balance_after < 0))
                        """)
                .param("walletIds", List.of(run.source().id(), run.destination().id()))
                .query(Integer.class)
                .single();
    }
}
