package io.github.z0zero.ledgerx.ledger;

import java.util.UUID;
import org.springframework.data.repository.Repository;

/** Append-only: there is no method to change or delete a transaction. */
interface TransactionRepository extends Repository<TransactionEntity, UUID> {

    TransactionEntity saveAndFlush(TransactionEntity transaction);
}
