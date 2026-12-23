package io.github.z0zero.ledgerx.system;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class RequestResultTest {

    @ParameterizedTest
    @CsvSource({
        "200, , SUCCESS",
        "201, , SUCCESS",
        "422, INSUFFICIENT_FUNDS, SUCCESS",
        "422, IDEMPOTENCY_KEY_REUSED, CLIENT_ERROR",
        "401, UNAUTHENTICATED, CLIENT_ERROR",
        "429, RATE_LIMITED, CLIENT_ERROR",
        "404, , CLIENT_ERROR",
        "500, INJECTED_FAULT, INJECTED_FAULT",
        "500, INTERNAL_ERROR, SERVER_ERROR",
        "503, TEMPORARILY_UNAVAILABLE, SERVER_ERROR",
        "500, , SERVER_ERROR"
    })
    void tellsBusinessOutcomesAndInjectedFaultsFromErrors(int status, ErrorCode code, RequestResult expected) {
        assertThat(RequestResult.of(status, code)).isEqualTo(expected);
    }
}
