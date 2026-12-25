package io.github.z0zero.ledgerx.sandbox.simulation;

enum CheckCode {
    COMPLETED,
    REPLAYED,
    DECLINED,
    REJECTED,
    BLOCKED,
    ROLLED_BACK,

    /** No request ended in a way that is not a defined answer. */
    UNEXPECTED_ERRORS,

    /** The client sent a request before another one was answered. Otherwise a run could not claim to be a race. */
    CONCURRENCY,

    SOURCE_BALANCE,
    DESTINATION_BALANCE,

    /** Both wallets together hold as much as before. */
    FUNDS_CONSERVED,

    /** There are exactly two ledger entries for every completed transfer. */
    LEDGER_ENTRIES,

    /** The ledger confirms every single answer, down to ids and balances. Totals alone would miss errors that cancel out. */
    ANSWERS_MATCH_LEDGER,

    /** Reconciliation finds no difference. */
    LEDGER_BALANCED,

    /** No wallet is or ever was below zero. */
    NO_NEGATIVE_BALANCE,

    /** Reconciliation noticed the injected error, and the error is gone. */
    DRIFT_DETECTED
}
