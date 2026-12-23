package io.github.z0zero.ledgerx.identity;

import io.github.z0zero.ledgerx.identity.User.Kind;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import java.time.Clock;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Creates users together with the workspace that holds their data. */
@Service
@Transactional(propagation = Propagation.MANDATORY)
public class Users {

    /** A new user and the workspace that was opened for them. */
    public record NewUser(UUID userId, UUID workspaceId) {}

    private final UserRepository users;
    private final WorkspaceService workspaces;
    private final Clock clock;

    Users(UserRepository users, WorkspaceService workspaces, Clock clock) {
        this.users = users;
        this.workspaces = workspaces;
        this.clock = clock;
    }

    /** Somebody who tries the sandbox without an account. */
    public NewUser createDemoUser(String displayName) {
        return create(User.withoutCredentials(Kind.DEMO, displayName, clock.instant()));
    }

    /** The other person in a simulation. Nobody can sign in as this user. */
    public NewUser createSimulatedUser(String displayName) {
        return create(User.withoutCredentials(Kind.SIMULATED, displayName, clock.instant()));
    }

    /** Somebody with an account. Fails if the address is taken. */
    NewUser createRegisteredUser(String email, String displayName, String passwordHash) {
        return create(User.registered(email, displayName, passwordHash, clock.instant()));
    }

    private NewUser create(User user) {
        UUID userId = users.saveAndFlush(user).getId();
        return new NewUser(userId, workspaces.open(userId));
    }

    @Transactional(readOnly = true)
    Optional<User> findByEmail(String email) {
        return users.findByEmail(email);
    }

    @Transactional(readOnly = true)
    UserProfile profile(UUID userId) {
        return users.findById(userId)
                .map(UserProfile::of)
                .orElseThrow(() -> new ApiException(ErrorCode.UNAUTHENTICATED, "This session is no longer valid."));
    }
}
