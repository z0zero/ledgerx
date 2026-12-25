package io.github.z0zero.ledgerx.sandbox.simulation;

/** What an answer means. */
enum Outcome {

    /** The money moved. */
    COMPLETED,

    /** The answer of an earlier request with the same key was returned again. */
    REPLAYED,

    /** The wallet did not hold enough money. */
    DECLINED,

    /** The key belongs to another payment. */
    REJECTED,

    /** Somebody without permission was turned away. */
    BLOCKED,

    /** The transfer crashed on request, and PostgreSQL undid it. */
    ROLLED_BACK,

    /** Anything else. Never counted as a business rejection. */
    ERROR
}
