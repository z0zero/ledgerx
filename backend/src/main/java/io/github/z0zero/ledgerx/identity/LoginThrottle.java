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

    /** At most about 35 MB, and more than the server can check in one period, so an address with failures is not pushed out. */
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
        Instant attempt = clock.instant();
        failuresByEmail.asMap().compute(email, (address, known) -> {
            RateLimit failures = known == null ? new RateLimit(FAILURES_ALLOWED, PERIOD) : known;
            failures.acquire(attempt, "Too many attempts to sign in with this email address. Try again later.");
            return failures;
        });
        boolean failed = false;
        try {
            Optional<User> user = check.get();
            failed = user.isEmpty();
            return user;
        } finally {
            if (!failed) {
                takeBack(email, attempt);
            }
        }
    }

    /** Remembers only addresses with failures. All others would take the place of those. */
    private void takeBack(String email, Instant attempt) {
        failuresByEmail.asMap().computeIfPresent(email, (address, failures) -> {
            failures.release(attempt);
            return failures.isUnused() ? null : failures;
        });
    }
}
