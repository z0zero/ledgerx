package io.github.z0zero.ledgerx.sandbox.simulation;

import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * What the database says about a run after its last request.
 *
 * @param transfers everything that the run or one of its requests left in the ledger, in the order of the decisions
 * @param negativeWallets how many of the wallets are or were below zero
 * @param balanced whether reconciliation found no difference
 */
record LedgerObservation(
        FinalBalances balances, List<RecordedTransfer> transfers, int negativeWallets, boolean balanced) {

    /** At most one if LedgerX works. More would mean that it executed a single request several times. */
    List<RecordedTransfer> transfersOf(@Nullable String requestId) {
        return transfers.stream()
                .filter(transfer -> transfer.requestId().equals(requestId))
                .toList();
    }

    int entryCount() {
        return transfers.stream()
                .mapToInt(transfer -> transfer.entries().size())
                .sum();
    }
}
