package io.github.z0zero.ledgerx.ledger;

import java.util.UUID;

/**
 * Notified while a transaction is being posted, before it commits. Throwing an exception rolls everything back, which is how
 * the sandbox demonstrates atomicity with real partial work in the database.
 */
public interface PostingCheckpoints {

    enum Stage {
        /** The debit is written, the credit is not. */
        AFTER_DEBIT,

        /** Everything is written, nothing is committed. */
        BEFORE_COMMIT
    }

    void reached(Stage stage, UUID transactionId);
}
