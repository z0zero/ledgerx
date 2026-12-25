package io.github.z0zero.ledgerx.sandbox;

import io.github.z0zero.ledgerx.identity.Sessions;
import io.github.z0zero.ledgerx.identity.StartedSession;
import io.github.z0zero.ledgerx.identity.Users;
import io.github.z0zero.ledgerx.identity.Users.NewUser;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.shared.sandbox.SandboxProperties;
import io.github.z0zero.ledgerx.shared.web.RateLimit;
import java.time.Clock;
import java.time.Duration;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Lets visitors in without an account. Everybody gets a user and a workspace of their own. */
@Service
@ConditionalOnSandbox
class DemoAccess {

    private static final String DISPLAY_NAME = "Demo user";

    private final Users users;
    private final SandboxFixture fixture;
    private final Sessions sessions;
    private final TransactionTemplate transaction;
    private final RateLimit limit;
    private final Clock clock;

    DemoAccess(
            Users users,
            SandboxFixture fixture,
            Sessions sessions,
            TransactionTemplate transaction,
            SandboxProperties sandbox,
            Clock clock) {
        this.users = users;
        this.fixture = fixture;
        this.sessions = sessions;
        this.transaction = transaction;
        this.limit = new RateLimit(sandbox.demoSessionsPerMinute(), Duration.ofMinutes(1));
        this.clock = clock;
    }

    StartedSession start(@Nullable String previousToken, String requestId) {
        limit.acquire(clock.instant(), "Many demo sessions are starting right now. Try again in a moment.");
        return transaction.execute(status -> {
            NewUser user = users.createDemoUser(DISPLAY_NAME);
            fixture.prepare(user.userId(), user.workspaceId(), requestId);
            return sessions.start(user.userId(), previousToken);
        });
    }
}
