package io.github.z0zero.ledgerx.identity;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import io.github.z0zero.ledgerx.shared.web.RateLimit;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;

/**
 * Slows down guessing. Failures are counted per email address, whether somebody registered it or not, so being refused says
 * nothing about the account.
 */
@Component
class LoginThrottle {

    static final int FAILURES_ALLOWED = 10;
    static final Duration PERIOD = Duration.ofMinutes(15);

    /** At most about 35 MB. With fewer addresses, a flood of others would soon make it forget the one under attack. */
    private static final int ADDRESSES_REMEMBERED = 100_000;

    private final Cache<String, RateLimit> failuresByEmail = Caffeine.newBuilder()
            .maximumSize(ADDRESSES_REMEMBERED)
            .expireAfterAccess(PERIOD)
            .build();
    private final Clock clock;

    LoginThrottle(Clock clock) {
        this.clock = clock;
    }

    /**
     * Runs a check of credentials, unless there were too many failures. The attempt counts as failed until the check says
     * otherwise, so guesses that arrive at the same time cannot slip past the limit together.
     *
     * @param check finds the user, or nothing if the credentials are wrong
     */
    Optional<User> attempt(String email, Supplier<Optional<User>> check) {
        RateLimit failures = failuresByEmail.get(email, address -> new RateLimit(FAILURES_ALLOWED, PERIOD, clock));
        Instant attempt = failures.acquire("Too many attempts to sign in with this email address. Try again later.");
        boolean failed = false;
        try {
            Optional<User> user = check.get();
            failed = user.isEmpty();
            return user;
        } finally {
            if (!failed) {
                failures.release(attempt);
            }
        }
    }
}
