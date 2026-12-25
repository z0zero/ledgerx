package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import org.jspecify.annotations.Nullable;

/**
 * A request before it is sent. Wallets and keys have no identifiers yet.
 *
 * @param sequence position in the plan, starting with 1
 * @param direction null for a request that only reads
 * @param amount null for a request that only reads
 * @param keyNumber requests with the same number use the same idempotency key; null for a request that only reads
 * @param fault the point at which the transfer is supposed to crash
 * @param probe the refusal that this request is supposed to meet
 */
record PlannedRequest(
        int sequence,
        Action action,
        @Nullable TransferDirection direction,
        String description,
        @Nullable Long amount,
        @Nullable Integer keyNumber,
        @Nullable Stage fault,
        @Nullable Probe probe) {

    enum Action {
        TRANSFER,
        READ_WALLET,
        READ_HISTORY
    }
}
