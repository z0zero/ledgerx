package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.params.provider.Arguments.arguments;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.Browser;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import io.github.z0zero.ledgerx.testsupport.HashesPasswords;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

@HashesPasswords
class RegistrationIT extends IntegrationTest {

    private static final String PASSWORD = "correct horse battery";

    Browser browser;
    String email;

    @BeforeEach
    void openBrowser() {
        browser = new Browser(port);
        email = UUID.randomUUID() + "@example.com";
    }

    static Stream<Arguments> invalidValues() {
        return Stream.of(
                arguments("displayName", null),
                arguments("displayName", " \t "),
                arguments("displayName", "x".repeat(61)),
                arguments("displayName", "Two\nlines"),
                arguments("displayName", "nul\0byte"),
                arguments("email", null),
                arguments("email", "  "),
                arguments("email", "not-an-address"),
                arguments("email", "two@at@example.com"),
                arguments("email", "nul\0byte@example.com"),
                arguments("email", "surrogate\uD800@example.com"),
                arguments("email", "x" + longestEmail()),
                arguments("password", null),
                arguments("password", ""),
                arguments("password", "x".repeat(9)),
                arguments("password", "é".repeat(9)),
                arguments("password", "x".repeat(73)),
                // 37 characters, but 74 bytes
                arguments("password", "é".repeat(37)));
    }

    @ParameterizedTest
    @MethodSource("invalidValues")
    void namesTheFieldThatIsWrong(String field, String value) {
        Map<String, Object> request = new HashMap<>(
                Map.of("displayName", "Ayu", "email", UUID.randomUUID() + "@example.com", "password", PASSWORD));
        request.put(field, value);

        ResponseEntity<JsonNode> response = browser.post("/register", request);

        assertThat(codeOf(response)).isEqualTo(ErrorCode.VALIDATION_FAILED.name());
        assertThat(response.getBody().path("errors"))
                .extracting(error -> error.path("field").asString())
                .containsExactly(field);
        assertThat(browser.sessionToken()).isNull();
    }

    static Stream<Arguments> valuesAtTheLimits() {
        return Stream.of(
                arguments("A", UUID.randomUUID() + "@example.com", "x".repeat(10)),
                arguments("x".repeat(60), longestEmail(), "x".repeat(72)),
                arguments("Ayu", UUID.randomUUID() + "@example.com", "é".repeat(10)),
                arguments("Ayu", UUID.randomUUID() + "@example.com", "é".repeat(36)),
                arguments("Ayu", UUID.randomUUID() + "@example.com", "  spaces count  "));
    }

    @ParameterizedTest
    @MethodSource("valuesAtTheLimits")
    void acceptsValuesAtTheLimits(String displayName, String address, String password) {
        ResponseEntity<JsonNode> registered = browser.register(displayName, address, password);

        assertThat(registered.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(registered.getBody().path("user").path("displayName").asString())
                .isEqualTo(displayName);
        assertThat(browser.login(address, password).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void anAddressCanBeRegisteredOnce() {
        browser.register("Ayu", email, PASSWORD);
        Browser somebodyElse = new Browser(port);

        ResponseEntity<JsonNode> response =
                somebodyElse.register("Budi", " " + email.toUpperCase(), "another password");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(codeOf(response)).isEqualTo(ErrorCode.EMAIL_ALREADY_REGISTERED.name());
        assertThat(somebodyElse.sessionToken()).isNull();
        assertThat(codeOf(somebodyElse.login(email, "another password")))
                .isEqualTo(ErrorCode.INVALID_CREDENTIALS.name());
        assertThat(somebodyElse.login(email, PASSWORD).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    /** Both requests find the address unused. Only the unique index can tell them apart. */
    @RepeatedTest(5)
    void simultaneousRegistrationsOfOneAddressCreateOneAccount() {
        List<ResponseEntity<JsonNode>> responses =
                Concurrently.run(2, index -> new Browser(port).register("Visitor " + index, email, PASSWORD));

        assertThat(responses)
                .extracting(response -> response.getStatusCode())
                .containsExactlyInAnyOrder(HttpStatus.CREATED, HttpStatus.CONFLICT);
        assertThat(responses)
                .filteredOn(response -> response.getStatusCode() == HttpStatus.CONFLICT)
                .extracting(RegistrationIT::codeOf)
                .containsExactly(ErrorCode.EMAIL_ALREADY_REGISTERED.name());
        assertThat(jdbc.sql("""
                                select count(*)
                                  from app_user u
                                  join workspace w on w.owner_id = u.id
                                  join auth_session s on s.user_id = u.id
                                 where u.email = :email
                                """).param("email", email).query(Long.class).single())
                .isEqualTo(1);
    }

    /** 254 characters, built from the longest parts that a mail address may have. */
    private static String longestEmail() {
        String unique = UUID.randomUUID().toString();
        return unique + "a".repeat(64 - unique.length()) + "@" + "b".repeat(63) + "." + "c".repeat(63) + "."
                + "d".repeat(57) + ".com";
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
