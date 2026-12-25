package io.github.z0zero.ledgerx.ledger;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Deliberately offers no way to load an account without locking it. */
interface AccountRepository extends Repository<AccountEntity, UUID> {

    AccountEntity saveAndFlush(AccountEntity account);

    /**
     * Locks the accounts in one statement, ordered by id. Every transaction acquires its locks in the same order, so two
     * transfers in opposite directions wait for each other instead of deadlocking. PostgreSQL has to do the ordering,
     * because {@link UUID#compareTo} compares signed numbers and yields a different order.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from AccountEntity a where a.workspaceId = :workspaceId and a.id in :ids order by a.id")
    List<AccountEntity> lockAll(UUID workspaceId, Collection<UUID> ids);
}
