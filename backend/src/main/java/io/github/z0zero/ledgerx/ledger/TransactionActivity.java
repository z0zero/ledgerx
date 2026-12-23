package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.activity.ActivityItem;
import io.github.z0zero.ledgerx.activity.ActivitySource;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;

/** Contributes money movements made by hand. Simulations report their transactions as one item. */
@Component
class TransactionActivity implements ActivitySource {

    private static final TransactionFilter MADE_BY_HAND =
            new TransactionFilter(null, null, null, TransactionFilter.Source.WALLETS, null, null);

    private final LedgerQueries ledger;

    TransactionActivity(LedgerQueries ledger) {
        this.ledger = ledger;
    }

    @Override
    public List<ActivityItem> recent(UUID workspaceId, int limit) {
        return ledger.search(workspaceId, MADE_BY_HAND, PageRequest.of(0, limit))
                .map(TransactionActivity::toItem)
                .getContent();
    }

    private static ActivityItem toItem(Transaction transaction) {
        boolean topUp = transaction.type() == TransactionType.TOP_UP;
        String destination = transaction.creditAccount().name();
        return new ActivityItem(
                transaction.id().toString(),
                topUp ? ActivityItem.Kind.TOP_UP : ActivityItem.Kind.TRANSFER,
                transaction.createdAt(),
                topUp ? "Sandbox funding" : "Transfer",
                topUp ? destination : transaction.debitAccount().name() + " to " + destination,
                transaction.amount(),
                topUp ? ActivityItem.Flow.IN : ActivityItem.Flow.NEUTRAL,
                transaction.status() == TransactionStatus.POSTED
                        ? ActivityItem.Status.POSTED
                        : ActivityItem.Status.DECLINED,
                null,
                transaction.id(),
                null);
    }
}
