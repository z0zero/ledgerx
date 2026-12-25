package io.github.z0zero.ledgerx.identity;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** @param email null for demo users, who have no account */
public record UserProfile(
        UUID id, String displayName, @Nullable String email, Kind kind) {

    public enum Kind {
        DEMO,
        REGISTERED
    }

    static UserProfile of(User user) {
        Kind kind = switch (user.kind()) {
            case DEMO -> Kind.DEMO;
            case REGISTERED -> Kind.REGISTERED;
            case SIMULATED -> throw new IllegalArgumentException("A simulated user never signs in");
        };
        return new UserProfile(user.getId(), user.displayName(), user.email(), kind);
    }
}
