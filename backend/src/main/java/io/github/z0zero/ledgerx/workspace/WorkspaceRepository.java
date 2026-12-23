package io.github.z0zero.ledgerx.workspace;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface WorkspaceRepository extends JpaRepository<Workspace, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from Workspace w where w.ownerId = :ownerId and w.status = ACTIVE")
    Optional<Workspace> lockActive(UUID ownerId);

    @Query("select w.id from Workspace w where w.ownerId = :ownerId and w.status = ACTIVE")
    Optional<UUID> findActiveId(UUID ownerId);
}
