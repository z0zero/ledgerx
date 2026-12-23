package io.github.z0zero.ledgerx.ledger;

import java.util.UUID;

/** Criteria for searching the ledger. Every criterion except the source is optional. */
public record TransactionFilter(
        TransactionType type, TransactionStatus status, UUID accountId, Source source, UUID runId, String query) {

    public enum Source {
        ALL,
        /** Made by hand. */
        WALLETS,
        /** Made by the simulation engine. */
        SIMULATIONS
    }
}
