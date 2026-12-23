package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.Browser;
import io.github.z0zero.ledgerx.testsupport.HashesPasswords;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

@HashesPasswords
class LoginIT extends IntegrationTest {

    private static final String PASSWORD = "correct horse battery";

    Browser browser;
    String email;

    @BeforeEach
    void register() {
        browser = new Browser(port);
        email = UUID.randomUUID() + "@example.com";
        browser.register("Ayu", email, PASSWORD);
    }

    @Test
    void doesNotTellWhetherTheAddressOrThePasswordIsWrong() {
        ResponseEntity<JsonNode> wrongPassword = browser.login(email, "wrong password");
        ResponseEntity<JsonNode> unknownAddress = browser.login("unknown-" + email, PASSWORD);

        assertThat(List.of(wrongPassword, unknownAddress)).allSatisfy(response -> {
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(response.getHeaders().get(HttpHeaders.SET_COOKIE)).isNull();
            assertThat(codeOf(response)).isEqualTo(ErrorCode.INVALID_CREDENTIALS.name());
            assertThat(response.getBody().path("detail"))
                    .isEqualTo(wrongPassword.getBody().path("detail"));
        });
    }

    @Test
    void needsAnAddressAndAPassword() {
        for (Map<String, String> incomplete : List.of(
                Map.of("password", PASSWORD),
                Map.of("email", "nul\0byte@example.com", "password", PASSWORD),
                Map.of("email", email),
                Map.of("email", email, "password", ""))) {
            assertThat(codeOf(browser.post("/login", incomplete))).isEqualTo(ErrorCode.VALIDATION_FAILED.name());
        }
    }

    @Test
    void tooManyFailuresBlockTheAddressEvenForTheRightPassword() {
        Browser attacker = new Browser(port);
        for (int attempt = 1; attempt <= 10; attempt++) {
            assertThat(codeOf(attacker.login(email, "guess number " + attempt)))
                    .isEqualTo(ErrorCode.INVALID_CREDENTIALS.name());
        }

        ResponseEntity<JsonNode> refused = attacker.login(email, PASSWORD);

        assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(codeOf(refused)).isEqualTo(ErrorCode.RATE_LIMITED.name());
        assertThat(Integer.parseInt(refused.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)))
                .isBetween(14 * 60, 15 * 60);
        assertThat(attacker.sessionToken()).isNull();
        assertThat(codeOf(attacker.login("unknown-" + email, PASSWORD)))
                .as("other addresses are not affected")
                .isEqualTo(ErrorCode.INVALID_CREDENTIALS.name());
        assertThat(browser.refresh().getStatusCode())
                .as("whoever is signed in stays signed in")
                .isEqualTo(HttpStatus.OK);
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
