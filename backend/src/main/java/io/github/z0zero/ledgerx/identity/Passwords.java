package io.github.z0zero.ledgerx.identity;

import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Hashes and verifies passwords. That is slow on purpose, so only a few computations run at a time. Otherwise anybody could
 * keep all processors busy with sign-ins and delay everything else.
 */
@Component
class Passwords {

    static final int MIN_CHARACTERS = 10;

    /** BCrypt ignores everything after it. */
    static final int MAX_BYTES = 72;

    private static final int COMPUTATIONS_AT_ONCE = 2;

    /** Everybody who waits occupies a thread that other requests need. */
    private static final int WAITING_AT_ONCE = 20;

    private static final Duration LONGEST_WAIT = Duration.ofSeconds(1);

    private final PasswordEncoder encoder;
    private final String hashOfNobody;
    private final Semaphore permits = new Semaphore(COMPUTATIONS_AT_ONCE, true);

    Passwords(PasswordEncoder encoder) {
        this.encoder = encoder;
        this.hashOfNobody = encoder.encode(UUID.randomUUID().toString());
    }

    static boolean isAcceptable(String password) {
        return password.codePointCount(0, password.length()) >= MIN_CHARACTERS && isReadCompletely(password);
    }

    private static boolean isReadCompletely(String password) {
        return password.getBytes(StandardCharsets.UTF_8).length <= MAX_BYTES;
    }

    String hash(String password) {
        return withPermit(() -> encoder.encode(password));
    }

    /**
     * Verifies a password.
     *
     * @param hash null if there is no such user. The answer then takes just as long, so it does not reveal which email
     *     addresses are registered.
     */
    boolean matches(String password, @Nullable String hash) {
        boolean matches = withPermit(() -> encoder.matches(password, hash == null ? hashOfNobody : hash));
        return matches && hash != null && isReadCompletely(password);
    }

    private <T> T withPermit(Supplier<T> computation) {
        if (!acquirePermit()) {
            throw new ApiException(
                            ErrorCode.RATE_LIMITED, "Many people are signing in right now. Try again in a moment.")
                    .retryAfter(Duration.ofSeconds(1));
        }
        try {
            return computation.get();
        } finally {
            permits.release();
        }
    }

    private boolean acquirePermit() {
        if (permits.getQueueLength() >= WAITING_AT_ONCE) {
            return false;
        }
        try {
            return permits.tryAcquire(LONGEST_WAIT.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return false;
        }
    }
}
