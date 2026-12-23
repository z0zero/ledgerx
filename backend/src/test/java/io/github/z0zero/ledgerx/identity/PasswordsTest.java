package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.Test;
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

    @Test
    void turnsAwayWhoeverWouldWaitTooLong() throws InterruptedException {
        CountDownLatch bothBusy = new CountDownLatch(2);
        CountDownLatch finish = new CountDownLatch(1);
        PasswordEncoder encoder = mock();
        when(encoder.encode("slow")).thenAnswer(call -> {
            bothBusy.countDown();
            finish.await();
            return "hash";
        });
        when(encoder.encode("next")).thenReturn("next hash");
        Passwords passwords = new Passwords(encoder);
        CompletableFuture<String> first = CompletableFuture.supplyAsync(() -> passwords.hash("slow"));
        CompletableFuture<String> second = CompletableFuture.supplyAsync(() -> passwords.hash("slow"));
        bothBusy.await();

        ApiException refused = catchThrowableOfType(ApiException.class, () -> passwords.hash("next"));

        assertThat(refused.code()).isEqualTo(ErrorCode.RATE_LIMITED);
        assertThat(refused.retryAfter()).isEqualTo(Duration.ofSeconds(1));
        finish.countDown();
        assertThat(first.join()).isEqualTo("hash");
        assertThat(second.join()).isEqualTo("hash");
        assertThat(passwords.hash("next")).isEqualTo("next hash");
    }
}
