package io.github.z0zero.ledgerx.sandbox;

import static io.github.z0zero.ledgerx.testsupport.ApiUser.transferBody;
import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Browser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import tools.jackson.databind.JsonNode;

/** The application outside of the sandbox environment, with the default settings except for the required signing key. */
@SpringBootTest(
        webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "ledgerx.security.jwt-secret=tests-only-tests-only-tests-only")
class SandboxDisabledIT extends IntegrationTest {

    @Autowired
    JwtDecoder jwtDecoder;

    Browser browser;
    ResponseEntity<JsonNode> session;
    ApiUser user;

    @BeforeEach
    void register() {
        browser = new Browser(port);
        session = browser.register("Ayu", UUID.randomUUID() + "@example.com", "correct horse battery");
        user = browser.user(session);
    }

    @Test
    void demoAccessDoesNotExist() {
        ResponseEntity<JsonNode> response = browser.startDemo();

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(codeOf(response)).isEqualTo(ErrorCode.NOT_FOUND.name());
        assertThat(response.getHeaders().get(HttpHeaders.SET_COOKIE)).isNull();
    }

    @ParameterizedTest
    @CsvSource({
        "POST, /api/v1/sandbox/reset",
        "GET, /api/v1/sandbox/scenarios",
        "GET, /api/v1/sandbox/simulations",
        "POST, /api/v1/sandbox/simulations",
        "POST, /api/v1/sandbox/simulations/preview",
        "GET, /api/v1/system/metrics"
    })
    void sandboxFeaturesAreClosedToEverybody(String method, String path) {
        assertThat(codeOf(call(anonymous(), method, path))).isEqualTo(ErrorCode.UNAUTHENTICATED.name());
        assertThat(codeOf(call(user, method, path))).isEqualTo(ErrorCode.ACCESS_DENIED.name());
    }

    @ParameterizedTest
    @ValueSource(strings = {"/swagger-ui/index.html", "/swagger-ui.html", "/v3/api-docs", "/v3/api-docs.yaml"})
    void theApiDocumentationIsNotServed(String path) {
        assertThat(codeOf(anonymous().get(path))).isEqualTo(ErrorCode.UNAUTHENTICATED.name());
        assertThat(codeOf(user.get(path))).isEqualTo(ErrorCode.ACCESS_DENIED.name());
    }

    @Test
    void sessionsCanUseWalletsAndNothingElse() {
        assertThat(jwtDecoder
                        .decode(session.getBody().path("accessToken").asString())
                        .getClaimAsString("scope"))
                .isEqualTo("wallet");
        assertThat(session.getHeaders().getFirst(HttpHeaders.SET_COOKIE)).contains("; Secure");
    }

    @Test
    void faultsCannotBeInjected() {
        UUID source = user.openWallet("Savings", 100_000);
        UUID destination = user.openWallet("Daily");

        ResponseEntity<JsonNode> response =
                user.post("/api/v1/transfers", transferBody(source, destination, 40_000), headers -> {
                    headers.set(ApiUser.IDEMPOTENCY_KEY, "transfer-1");
                    headers.set(FaultInjection.HEADER, "AFTER_DEBIT");
                });

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(user.balanceOf(destination)).isEqualTo(40_000);
    }

    /** They can still be in the database, for example after the sandbox mode was switched off. */
    @Test
    void demoSessionsFromTheSandboxHaveEnded() {
        ApiUser demoUser = newUser();

        browser.useSessionToken(insertSession(demoUser.id()));
        assertThat(codeOf(browser.refresh())).isEqualTo(ErrorCode.SESSION_EXPIRED.name());

        browser.useSessionToken(insertSession(user.id()));
        assertThat(browser.refresh().getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    private String insertSession(UUID userId) {
        String token = "test-" + UUID.randomUUID();
        jdbc.sql("""
                        insert into auth_session (id, user_id, token_hash, created_at, expires_at)
                        values (gen_random_uuid(), :userId, encode(sha256(convert_to(:token, 'UTF8')), 'hex'),
                                now(), now() + interval '1 day')
                        """).param("userId", userId).param("token", token).update();
        return token;
    }

    private static ResponseEntity<JsonNode> call(ApiUser user, String method, String path) {
        return method.equals("GET") ? user.get(path) : user.post(path, Map.of());
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
