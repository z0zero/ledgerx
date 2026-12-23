package io.github.z0zero.ledgerx.payment;

import io.github.z0zero.ledgerx.ledger.Transaction;

/** @param replayed true if the transaction was made by an earlier request with the same idempotency key */
public record PaymentResult(Transaction transaction, boolean replayed) {}
