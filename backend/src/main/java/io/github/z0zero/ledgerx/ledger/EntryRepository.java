package io.github.z0zero.ledgerx.ledger;

import org.springframework.data.repository.Repository;

/** Append-only: there is no method to change or delete an entry. */
interface EntryRepository extends Repository<EntryEntity, Long> {

    EntryEntity saveAndFlush(EntryEntity entry);
}
