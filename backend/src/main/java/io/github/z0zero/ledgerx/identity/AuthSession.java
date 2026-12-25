package io.github.z0zero.ledgerx.identity;

import io.github.z0zero.ledgerx.shared.AssignedIdEntity;
import io.github.z0zero.ledgerx.shared.Ids;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A browser in which somebody signed in. Ends when it expires or is revoked, whichever comes first. */
@Entity
@Table(name = "auth_session")
class AuthSession extends AssignedIdEntity {

    @Column(updatable = false)
    private UUID userId;

    @Column(updatable = false)
    private String tokenHash;

    @Column(updatable = false)
    private Instant createdAt;

    @Column(updatable = false)
    private Instant expiresAt;

    private Instant revokedAt;

    protected AuthSession() {}

    AuthSession(UUID userId, String tokenHash, Instant createdAt, Instant expiresAt) {
        super(Ids.next());
        this.userId = userId;
        this.tokenHash = tokenHash;
        this.createdAt = createdAt;
        this.expiresAt = expiresAt;
    }
}
