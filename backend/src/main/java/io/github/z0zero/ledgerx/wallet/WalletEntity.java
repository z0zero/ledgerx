package io.github.z0zero.ledgerx.wallet;

import io.github.z0zero.ledgerx.shared.AssignedIdEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.Immutable;

/** The product view of a ledger account. Shares its identifier with the account, which owns the balance. */
@Entity
@Immutable
@Table(name = "wallet")
class WalletEntity extends AssignedIdEntity {

    enum Purpose {
        STANDARD,
        SIMULATION
    }

    private UUID workspaceId;

    private String name;

    @Enumerated(EnumType.STRING)
    private Purpose purpose;

    private UUID simulationRunId;

    private Instant createdAt;

    protected WalletEntity() {}

    WalletEntity(UUID accountId, UUID workspaceId, String name, UUID simulationRunId, Instant createdAt) {
        super(accountId);
        this.workspaceId = workspaceId;
        this.name = name;
        this.purpose = simulationRunId == null ? Purpose.STANDARD : Purpose.SIMULATION;
        this.simulationRunId = simulationRunId;
        this.createdAt = createdAt;
    }

    String name() {
        return name;
    }

    UUID simulationRunId() {
        return simulationRunId;
    }

    Instant createdAt() {
        return createdAt;
    }
}
