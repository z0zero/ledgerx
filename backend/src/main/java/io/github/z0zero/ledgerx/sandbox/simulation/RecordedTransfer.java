package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.Direction;
import io.github.z0zero.ledgerx.ledger.LedgerEntry;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * A transfer as the ledger recorded it.
 *
 * @param requestId the request that created it
 * @param decidedAt taken while both accounts were locked, so it follows the order in which balances changed
 * @param availableWhenDeclined balance of the debited wallet, null if the money moved
 * @param entries empty if the transfer was declined
 */
record RecordedTransfer(
        UUID id,
        String requestId,
        Instant decidedAt,
        long amount,
        @Nullable Long availableWhenDeclined,
        List<LedgerEntry> entries) {

    /** Balance of the debited wallet at the moment of the decision. */
    @Nullable
    Long available() {
        return availableWhenDeclined != null
                ? availableWhenDeclined
                : debits().stream().map(LedgerEntry::balanceBefore).findFirst().orElse(null);
    }

    long transferred() {
        return debits().stream().mapToLong(LedgerEntry::amount).sum();
    }

    private List<LedgerEntry> debits() {
        return entries.stream()
                .filter(entry -> entry.direction() == Direction.DEBIT)
                .toList();
    }
}
