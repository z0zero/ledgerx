package io.github.z0zero.ledgerx.sandbox.simulation;

/** The experiments of the playground, in the order in which they are offered. */
enum ScenarioId {
    CONCURRENT_TRANSFERS,
    NORMAL_TRANSFER,
    INSUFFICIENT_BALANCE,
    DUPLICATE_REQUESTS,
    FAILED_TRANSACTION,
    UNAUTHORIZED_ACCESS,
    LEDGER_RECONCILIATION
}
