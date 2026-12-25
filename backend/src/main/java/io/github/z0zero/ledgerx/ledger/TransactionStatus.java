package io.github.z0zero.ledgerx.ledger;

public enum TransactionStatus {

    /** Money moved. */
    POSTED,

    /** The request was valid, but a business rule did not allow the movement. */
    DECLINED
}
