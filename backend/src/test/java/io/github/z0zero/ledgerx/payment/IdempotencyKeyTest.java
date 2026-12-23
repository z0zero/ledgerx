package io.github.z0zero.ledgerx.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

class IdempotencyKeyTest {

    @ParameterizedTest
    @ValueSource(strings = {"12345678", "018f3a1e-7c11-7b3e-9d1e-6f0c1a2b3c4d", "order:42.retry_1"})
    void acceptsCommonKeyFormats(String key) {
        assertThat(IdempotencyKey.parse(key).value()).isEqualTo(key);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"short", "has a space", "line\nbreak-123", "ünïcödé-key", "12345678 "})
    void rejectsEverythingElse(String key) {
        assertThatExceptionOfType(ApiException.class)
                .isThrownBy(() -> IdempotencyKey.parse(key))
                .extracting(ApiException::code)
                .isEqualTo(ErrorCode.IDEMPOTENCY_KEY_REQUIRED);
    }

    @ParameterizedTest
    @ValueSource(ints = {7, 81})
    void rejectsKeysOutsideTheLengthLimits(int length) {
        assertThatExceptionOfType(ApiException.class).isThrownBy(() -> IdempotencyKey.parse("k".repeat(length)));
    }
}
