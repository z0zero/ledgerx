package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.lang.Thread.State;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.security.crypto.password.PasswordEncoder;

class PasswordsTest {

    private final PasswordEncoder bcrypt = new SecurityConfiguration().passwordEncoder();

    @Test
    void verifiesItsOwnHashes() {
        Passwords passwords = new Passwords(bcrypt);
        String hash = passwords.hash("correct horse battery");

        assertThat(hash).startsWith("{bcrypt}");
        assertThat(passwords.matches("correct horse battery", hash)).isTrue();
        assertThat(passwords.matches("wrong password", hash)).isFalse();
    }

    /** An emoji takes four bytes, which must not make a short password look long enough. */
    @ParameterizedTest
    @CsvSource({
        "x, 9, false",
        "x, 10, true",
        "x, 72, true",
        "x, 73, false",
        "🔑, 9, false",
        "🔑, 18, true",
        "🔑, 19, false"
    })
    void acceptsTenCharactersOrMoreThatBCryptReadsCompletely(String character, int count, boolean expected) {
        assertThat(Passwords.isAcceptable(character.repeat(count))).isEqualTo(expected);
    }

    @Test
    void doesTheSameWorkWhenThereIsNoUser() {
        PasswordEncoder encoder = mock();
        when(encoder.encode(any())).thenReturn("hash of nobody");
        when(encoder.matches("guess", "hash of nobody")).thenReturn(true);

        assertThat(new Passwords(encoder).matches("guess", null)).isFalse();

        verify(encoder).matches("guess", "hash of nobody");
    }

    /** BCrypt alone accepts anything that begins with the right 72 bytes. */
    @Test
    void doesNotIgnoreTheEndOfALongPassword() {
        String longest = "x".repeat(72);
        Passwords passwords = new Passwords(bcrypt);
        String hash = passwords.hash(longest);

        assertThat(bcrypt.matches(longest + "y", hash)).isTrue();
        assertThat(passwords.matches(longest + "y", hash)).isFalse();
        assertThat(passwords.matches(longest, hash)).isTrue();
    }

    @Nested
    class WhileTwoComputationsAreRunning {

        private final CountDownLatch finish = new CountDownLatch(1);
        private final PasswordEncoder encoder = mock();
        private Passwords passwords;
        private List<CompletableFuture<String>> running;

        @BeforeEach
        void keepBothBusy() throws InterruptedException {
            CountDownLatch bothBusy = new CountDownLatch(2);
            when(encoder.encode("slow")).thenAnswer(call -> {
                bothBusy.countDown();
                finish.await();
                return "hash";
            });
            when(encoder.encode("next")).thenReturn("next hash");
            passwords = new Passwords(encoder);
            running = Stream.generate(() -> CompletableFuture.supplyAsync(() -> passwords.hash("slow")))
                    .limit(2)
                    .toList();
            bothBusy.await();
        }

        @AfterEach
        void letThemFinish() {
            finish.countDown();
            assertThat(running).allSatisfy(hash -> assertThat(hash.join()).isEqualTo("hash"));
            assertThat(passwords.hash("next")).isEqualTo("next hash");
        }

        @Test
        void turnsAwayWhoeverWouldWaitTooLong() {
            assertRefused();
        }

        @Test
        void turnsAwayWhoeverFindsTooManyOthersWaiting() throws InterruptedException {
            List<Thread> waiting = Stream.generate(() -> Thread.ofPlatform().start(() -> passwords.hash("next")))
                    .limit(20)
                    .toList();
            await().until(() -> waiting.stream().allMatch(thread -> thread.getState() == State.TIMED_WAITING));

            assertRefused();

            assertThat(waiting).as("they came first and still wait").allMatch(Thread::isAlive);
            finish.countDown();
            for (Thread thread : waiting) {
                thread.join();
            }
        }

        private void assertRefused() {
            ApiException refused = catchThrowableOfType(ApiException.class, () -> passwords.hash("next"));

            assertThat(refused.code()).isEqualTo(ErrorCode.RATE_LIMITED);
            assertThat(refused.retryAfter()).isEqualTo(Duration.ofSeconds(1));
        }
    }
}
