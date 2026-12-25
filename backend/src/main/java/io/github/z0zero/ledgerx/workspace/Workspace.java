package io.github.z0zero.ledgerx.workspace;

import io.github.z0zero.ledgerx.shared.AssignedIdEntity;
import io.github.z0zero.ledgerx.shared.Ids;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "workspace")
class Workspace extends AssignedIdEntity {

    enum Status {
        ACTIVE,
        ARCHIVED
    }

    @Column(updatable = false)
    private UUID ownerId;

    @Enumerated(EnumType.STRING)
    private Status status;

    @Column(updatable = false)
    private Instant createdAt;

    private Instant archivedAt;

    protected Workspace() {}

    Workspace(UUID ownerId, Instant createdAt) {
        super(Ids.next());
        this.ownerId = ownerId;
        this.status = Status.ACTIVE;
        this.createdAt = createdAt;
    }

    void archive(Instant now) {
        this.status = Status.ARCHIVED;
        this.archivedAt = now;
    }
}
