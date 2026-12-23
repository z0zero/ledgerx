package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.github.benmanes.caffeine.cache.Cache;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class LoginThrottleTest {

    private static final Instant START = Instant.parse("2026-01-01T12:00:00Z");
    private static final String EMAIL = "ayu@example.com";

    private final Clock clock = mock();
    private final LoginThrottle throttle = new LoginThrottle(clock);
    private final User user = User.registered(EMAIL, "Ayu", "hash", START);

    @BeforeEach
    void start() {
        when(clock.instant()).thenReturn(START);
    }

    @Test
    void refusesEverythingAfterTenFailuresUntilTheOldestIsForgotten() {
        failAttempts(10);
        Supplier<Optional<User>> check = mock();

        ApiException refused = catchThrowableOfType(ApiException.class, () -> throttle.attempt(EMAIL, check));

        assertThat(refused.code()).isEqualTo(ErrorCode.RATE_LIMITED);
        assertThat(refused.retryAfter()).isEqualTo(Duration.ofMinutes(15));
        verifyNoInteractions(check);

        when(clock.instant()).thenReturn(START.plus(Duration.ofMinutes(15)));
        assertThat(succeed(EMAIL)).contains(user);
    }

    @Test
    void countsEveryAddressSeparately() {
        failAttempts(10);

        assertThat(succeed("budi@example.com")).contains(user);
    }

    @Test
    void successesAndAbortedChecksDoNotCount() {
        failAttempts(9);
        for (int attempt = 0; attempt < 20; attempt++) {
            assertThat(succeed(EMAIL)).contains(user);
            catchThrowableOfType(
                    IllegalStateException.class,
                    () -> throttle.attempt(EMAIL, () -> {
                        throw new IllegalStateException("The check could not run");
                    }));
        }

        failAttempts(1);

        assertThat(catchThrowableOfType(ApiException.class, () -> succeed(EMAIL)))
                .isNotNull();
    }

    /** Otherwise a flood of attempts that never reach a password check would push out the addresses with failures. */
    @Test
    void remembersOnlyAddressesWithFailures() {
        failAttempts(1);
        succeed("budi@example.com");
        catchThrowableOfType(
                IllegalStateException.class,
                () -> throttle.attempt("citra@example.com", () -> {
                    throw new IllegalStateException("The check could not run");
                }));

        assertThat(ReflectionTestUtils.getField(throttle, "failuresByEmail"))
                .extracting(cache -> ((Cache<?, ?>) cache).asMap().keySet())
                .isEqualTo(Set.of(EMAIL));
    }

    @Test
    void simultaneousGuessesDoNotSlipPastTheLimit() {
        AtomicInteger checked = new AtomicInteger();

        Concurrently.run(50, index -> {
            try {
                return throttle.attempt(EMAIL, () -> {
                    checked.incrementAndGet();
                    return Optional.empty();
                });
            } catch (ApiException refused) {
                return refused;
            }
        });

        assertThat(checked).hasValue(10);
    }

    private void failAttempts(int times) {
        for (int attempt = 0; attempt < times; attempt++) {
            assertThat(throttle.attempt(EMAIL, Optional::empty)).isEmpty();
        }
    }

    private Optional<User> succeed(String email) {
        return throttle.attempt(email, () -> Optional.of(user));
    }
}
