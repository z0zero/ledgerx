package io.github.z0zero.ledgerx.sandbox.simulation;

/** How the requests of a run use idempotency keys. */
enum IdempotencyMode {

    /** The same payment is sent again and again. */
    SHARED_KEY,

    /** The key of the first payment is reused for payments of another amount. */
    SHARED_KEY_CHANGED_AMOUNT,

    /** Every request is a payment of its own. */
    UNIQUE_KEYS
}
