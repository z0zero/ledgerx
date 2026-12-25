package io.github.z0zero.ledgerx.identity;

import io.github.z0zero.ledgerx.identity.User.Kind;
import io.github.z0zero.ledgerx.shared.sandbox.SandboxProperties;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps people signed in. A session hands out short-lived access tokens for as long as it lasts. Its own token stays the same
 * the whole time, so several tabs can refresh at once without invalidating each other.
 */
@Service
@Transactional
public class Sessions {

    private final AuthSessionRepository sessions;
    private final UserRepository users;
    private final AccessTokens accessTokens;
    private final SessionCookie cookie;
    private final SecurityProperties security;
    private final SandboxProperties sandbox;
    private final Clock clock;

    Sessions(
            AuthSessionRepository sessions,
            UserRepository users,
            AccessTokens accessTokens,
            SessionCookie cookie,
            SecurityProperties security,
            SandboxProperties sandbox,
            Clock clock) {
        this.sessions = sessions;
        this.users = users;
        this.accessTokens = accessTokens;
        this.cookie = cookie;
        this.security = security;
        this.sandbox = sandbox;
        this.clock = clock;
    }

    /**
     * Signs a user in.
     *
     * @param previousToken token of the session this browser had until now. It ends, because the browser is about to forget it.
     */
    public StartedSession start(UUID userId, @Nullable String previousToken) {
        end(previousToken);
        SessionToken token = SessionToken.generate();
        Instant now = clock.instant();
        sessions.saveAndFlush(new AuthSession(userId, token.hash(), now, now.plus(security.sessionLifetime())));
        return new StartedSession(withAccessToken(users.findById(userId).orElseThrow()), cookie.holding(token));
    }

    /** Issues a new access token. Demo users exist only in the sandbox, so elsewhere their sessions have ended. */
    @Transactional(readOnly = true)
    Session refresh(@Nullable String token) {
        if (token == null) {
            throw expired();
        }
        return sessions.findUser(new SessionToken(token).hash(), clock.instant())
                .filter(user -> sandbox.enabled() || user.kind() == Kind.REGISTERED)
                .map(this::withAccessToken)
                .orElseThrow(Sessions::expired);
    }

    /** Ending a session that does not exist or has already ended changes nothing. */
    void end(@Nullable String token) {
        if (token != null) {
            sessions.revoke(new SessionToken(token).hash(), clock.instant());
        }
    }

    private Session withAccessToken(User user) {
        String[] scopes =
                sandbox.enabled() ? new String[] {Scopes.WALLET, Scopes.SANDBOX} : new String[] {Scopes.WALLET};
        String accessToken = accessTokens.issue(user.getId(), security.accessTokenLifetime(), scopes);
        return new Session(
                accessToken, Session.BEARER, security.accessTokenLifetime().toSeconds(), UserProfile.of(user));
    }

    private static ApiException expired() {
        return new ApiException(ErrorCode.SESSION_EXPIRED, "Your session has ended. Sign in again.");
    }
}
