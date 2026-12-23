package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.identity.AuthController.LoginRequest;
import io.github.z0zero.ledgerx.identity.AuthController.RegisterRequest;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/** With debug logging, Spring prints the objects it reads from requests and writes to responses. */
class SecretsStayOutOfLogsTest {

    private static final String SECRET = "correct horse battery";
    private static final String EMAIL = "somebody@example.com";

    static Stream<Object> bodiesWithSecrets() {
        return Stream.of(
                new LoginRequest(EMAIL, SECRET),
                new RegisterRequest("Somebody", EMAIL, SECRET),
                new Session(
                        SECRET,
                        Session.BEARER,
                        600,
                        new UserProfile(UUID.randomUUID(), "Somebody", EMAIL, UserProfile.Kind.REGISTERED)));
    }

    @ParameterizedTest
    @MethodSource("bodiesWithSecrets")
    void aPrintedBodyRevealsNeitherSecretNorPerson(Object body) {
        assertThat(body.toString()).doesNotContain(SECRET, EMAIL, "Somebody");
    }
}
