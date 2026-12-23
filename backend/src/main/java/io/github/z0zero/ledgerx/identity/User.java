package io.github.z0zero.ledgerx.identity;

import io.github.z0zero.ledgerx.shared.AssignedIdEntity;
import io.github.z0zero.ledgerx.shared.Ids;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

/** Somebody who owns a workspace. Only registered users have an email address and a password. */
@Entity
@Table(name = "app_user")
@Immutable
class User extends AssignedIdEntity {

    enum Kind {
        /** Created an account and signs in with a password. */
        REGISTERED,
        /** Tries the sandbox without an account. */
        DEMO,
        /** Plays the other person in a simulation. Nobody can sign in as this user. */
        SIMULATED
    }

    @Enumerated(EnumType.STRING)
    private Kind kind;

    private String email;
    private String displayName;
    private String passwordHash;
    private Instant createdAt;

    protected User() {}

    private User(Kind kind, String email, String displayName, String passwordHash, Instant createdAt) {
        super(Ids.next());
        this.kind = kind;
        this.email = email;
        this.displayName = displayName;
        this.passwordHash = passwordHash;
        this.createdAt = createdAt;
    }

    static User registered(String email, String displayName, String passwordHash, Instant now) {
        return new User(Kind.REGISTERED, email, displayName, passwordHash, now);
    }

    static User withoutCredentials(Kind kind, String displayName, Instant now) {
        return new User(kind, null, displayName, null, now);
    }

    Kind kind() {
        return kind;
    }

    String email() {
        return email;
    }

    String displayName() {
        return displayName;
    }

    String passwordHash() {
        return passwordHash;
    }
}
