package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.activity.ActivityItem;
import io.github.z0zero.ledgerx.activity.ActivitySource;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Contributes money movements made by hand. Simulations report their transactions as one item. */
@Component
class TransactionActivity implements ActivitySource {

    private final JdbcClient jdbc;

    TransactionActivity(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<ActivityItem> recent(UUID workspaceId, int limit) {
        return jdbc.sql("""
                        select t.id, t.type, t.status, t.amount, t.created_at, debit.name as source, credit.name as destination
                          from ledger_transaction t
                          join ledger_account debit on debit.id = t.debit_account_id
                          join ledger_account credit on credit.id = t.credit_account_id
                         where t.workspace_id = :workspaceId and t.correlation_id is null
                         order by t.created_at desc, t.id desc
                         limit :limit
                        """)
                .param("workspaceId", workspaceId)
                .param("limit", limit)
                .query((row, index) -> toItem(row))
                .list();
    }

    private static ActivityItem toItem(ResultSet row) throws SQLException {
        UUID id = row.getObject("id", UUID.class);
        boolean topUp = TransactionType.valueOf(row.getString("type")) == TransactionType.TOP_UP;
        String destination = row.getString("destination");
        return new ActivityItem(
                id.toString(),
                topUp ? ActivityItem.Kind.TOP_UP : ActivityItem.Kind.TRANSFER,
                row.getObject("created_at", OffsetDateTime.class).toInstant(),
                topUp ? "Sandbox funding" : "Transfer",
                topUp ? destination : row.getString("source") + " to " + destination,
                row.getLong("amount"),
                topUp ? ActivityItem.Flow.IN : ActivityItem.Flow.NEUTRAL,
                ActivityItem.Status.valueOf(row.getString("status")),
                null,
                id,
                null);
    }
}
