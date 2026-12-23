package io.github.z0zero.ledgerx.ledger;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Read model of the ledger. Plain SQL projections keep the queries visible and never load the account entity, whose instances
 * are reserved for the posting engine.
 */
@Service
@Transactional(readOnly = true)
public class LedgerQueries {

    private static final String SELECT_TRANSACTIONS = """
            select t.id, t.type, t.status, t.decline_reason, t.amount, t.currency, t.available_balance, t.note,
                   t.request_id, t.correlation_id, t.created_at, coalesce(c.origin, d.origin) as origin,
                   d.id as debit_id, d.name as debit_name, d.kind as debit_kind,
                   c.id as credit_id, c.name as credit_name, c.kind as credit_kind
              from ledger_transaction t
              join ledger_account d on d.id = t.debit_account_id
              join ledger_account c on c.id = t.credit_account_id
            """;

    private final JdbcClient jdbc;

    LedgerQueries(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Transaction> find(UUID workspaceId, UUID transactionId) {
        return jdbc
                .sql(SELECT_TRANSACTIONS + " where t.workspace_id = :workspaceId and t.id = :id")
                .param("workspaceId", workspaceId)
                .param("id", transactionId)
                .query(LedgerQueries::toTransactionWithoutEntries)
                .list()
                .stream()
                .map(transaction -> withEntries(List.of(transaction)).getFirst())
                .findFirst();
    }

    /** Newest first. */
    public Page<Transaction> search(UUID workspaceId, TransactionFilter filter, Pageable page) {
        List<String> conditions = new ArrayList<>(List.of("t.workspace_id = :workspaceId"));
        Map<String, Object> parameters = new HashMap<>(Map.of("workspaceId", workspaceId));
        if (filter.type() != null) {
            conditions.add("t.type = :type");
            parameters.put("type", filter.type().name());
        }
        if (filter.status() != null) {
            conditions.add("t.status = :status");
            parameters.put("status", filter.status().name());
        }
        if (filter.accountId() != null) {
            conditions.add(":accountId in (t.debit_account_id, t.credit_account_id)");
            parameters.put("accountId", filter.accountId());
        }
        if (filter.runId() != null) {
            conditions.add("t.correlation_id = :runId");
            parameters.put("runId", filter.runId());
        }
        switch (filter.source()) {
            case WALLETS -> conditions.add("t.correlation_id is null");
            case SIMULATIONS -> conditions.add("t.correlation_id is not null");
            case ALL -> {}
        }
        if (filter.query() != null && !filter.query().isBlank()) {
            conditions.add("(t.id::text like :prefix or t.request_id like :prefix or t.note ilike :substring)");
            String text = escapeLikePattern(filter.query().strip());
            parameters.put("prefix", text.toLowerCase(Locale.ROOT) + "%");
            parameters.put("substring", "%" + text + "%");
        }
        String where = " where " + String.join(" and ", conditions);

        long total = jdbc.sql("select count(*) from ledger_transaction t" + where)
                .params(parameters)
                .query(Long.class)
                .single();
        List<Transaction> transactions = jdbc.sql(SELECT_TRANSACTIONS
                        + where
                        + " order by t.created_at desc, t.id desc limit :limit offset :offset")
                .params(parameters)
                .param("limit", page.getPageSize())
                .param("offset", page.getOffset())
                .query(LedgerQueries::toTransactionWithoutEntries)
                .list();
        return new PageImpl<>(withEntries(transactions), page, total);
    }

    /** The history of one account, newest first. A declined transfer only concerns the account it would have debited. */
    public Page<AccountMovement> movements(UUID workspaceId, UUID accountId, Pageable page) {
        String from = """
                  from ledger_transaction t
                  join ledger_account counterparty on counterparty.id =
                       case when t.debit_account_id = :accountId then t.credit_account_id else t.debit_account_id end
                  left join ledger_entry e on e.transaction_id = t.id and e.account_id = :accountId
                 where t.workspace_id = :workspaceId
                   and (t.debit_account_id = :accountId or (t.credit_account_id = :accountId and t.status = 'POSTED'))
                """;
        long total = jdbc.sql("select count(*) " + from)
                .param("workspaceId", workspaceId)
                .param("accountId", accountId)
                .query(Long.class)
                .single();
        List<AccountMovement> movements = jdbc.sql(
                        """
                        select t.id, t.type, t.status, t.decline_reason, t.amount, t.note, t.created_at,
                               t.debit_account_id = :accountId as debited, counterparty.name as counterparty, e.balance_after
                        """ + from + " order by t.created_at desc, t.id desc limit :limit offset :offset")
                .param("workspaceId", workspaceId)
                .param("accountId", accountId)
                .param("limit", page.getPageSize())
                .param("offset", page.getOffset())
                .query((row, index) -> new AccountMovement(
                        row.getObject("id", UUID.class),
                        TransactionType.valueOf(row.getString("type")),
                        TransactionStatus.valueOf(row.getString("status")),
                        declineReason(row),
                        row.getBoolean("debited") ? Direction.DEBIT : Direction.CREDIT,
                        row.getLong("amount"),
                        row.getString("counterparty"),
                        row.getObject("balance_after", Long.class),
                        row.getString("note"),
                        row.getObject("created_at", OffsetDateTime.class).toInstant()))
                .list();
        return new PageImpl<>(movements, page, total);
    }

    private List<Transaction> withEntries(List<Transaction> transactions) {
        if (transactions.isEmpty()) {
            return transactions;
        }
        Map<UUID, List<LedgerEntry>> entries = new HashMap<>();
        jdbc.sql("""
                        select e.transaction_id, e.id, e.direction, e.amount, e.balance_after, a.id as account_id, a.name, a.kind
                          from ledger_entry e
                          join ledger_account a on a.id = e.account_id
                         where e.transaction_id in (:ids)
                         order by e.id
                        """)
                .param("ids", transactions.stream().map(Transaction::id).toList())
                .query(row -> {
                    entries.computeIfAbsent(row.getObject("transaction_id", UUID.class), id -> new ArrayList<>())
                            .add(LedgerEntry.of(
                                    row.getLong("id"),
                                    new AccountRef(
                                            row.getObject("account_id", UUID.class),
                                            row.getString("name"),
                                            AccountKind.valueOf(row.getString("kind"))),
                                    Direction.valueOf(row.getString("direction")),
                                    row.getLong("amount"),
                                    row.getLong("balance_after")));
                });
        return transactions.stream()
                .map(transaction -> transaction.withEntries(entries.getOrDefault(transaction.id(), List.of())))
                .toList();
    }

    private static Transaction toTransactionWithoutEntries(ResultSet row, int index) throws SQLException {
        return new Transaction(
                row.getObject("id", UUID.class),
                TransactionType.valueOf(row.getString("type")),
                TransactionStatus.valueOf(row.getString("status")),
                declineReason(row),
                row.getLong("amount"),
                row.getString("currency"),
                account(row, "debit"),
                account(row, "credit"),
                row.getObject("available_balance", Long.class),
                row.getString("note"),
                row.getString("request_id"),
                row.getString("origin"),
                row.getObject("correlation_id", UUID.class),
                row.getObject("created_at", OffsetDateTime.class).toInstant(),
                List.of());
    }

    private static AccountRef account(ResultSet row, String side) throws SQLException {
        return new AccountRef(
                row.getObject(side + "_id", UUID.class),
                row.getString(side + "_name"),
                AccountKind.valueOf(row.getString(side + "_kind")));
    }

    private static DeclineReason declineReason(ResultSet row) throws SQLException {
        String reason = row.getString("decline_reason");
        return reason == null ? null : DeclineReason.valueOf(reason);
    }

    private static String escapeLikePattern(String text) {
        return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
