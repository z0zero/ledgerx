package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Browser;
import io.github.z0zero.ledgerx.testsupport.HashesPasswords;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.bcrypt.BCrypt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import tools.jackson.databind.JsonNode;

/** Sessions of people with an account: how they start, continue and end. */
@HashesPasswords
class AuthenticationIT extends IntegrationTest {

    private static final String PASSWORD = "correct horse battery";
    private static final String ME = "/api/v1/me";

    @Autowired
    JwtEncoder jwtEncoder;

    @Autowired
    JwtDecoder jwtDecoder;

    Browser browser;
    String email;

    @BeforeEach
    void openBrowser() {
        browser = new Browser(port);
        email = uniqueEmail();
    }

    @Test
    void anAccountFromRegistrationToTheNextSignIn() {
        ResponseEntity<JsonNode> registered =
                browser.register("  Ayu Lestari ", " " + email.toUpperCase() + " ", PASSWORD);

        assertThat(registered.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(registered.getBody().path("tokenType").asString()).isEqualTo("Bearer");
        assertThat(registered.getBody().path("expiresInSeconds").asInt()).isEqualTo(600);
        JsonNode profile = registered.getBody().path("user");
        assertThat(profile.path("displayName").asString()).isEqualTo("Ayu Lestari");
        assertThat(profile.path("email").asString()).isEqualTo(email);
        assertThat(profile.path("kind").asString()).isEqualTo("REGISTERED");
        assertThat(browser.user(registered).get(ME).getBody()).isEqualTo(profile);
        assertThat(browser.user(registered)
                        .get("/api/v1/wallets")
                        .getBody()
                        .path("wallets")
                        .isEmpty())
                .isTrue();

        ResponseEntity<JsonNode> refreshed = browser.refresh();

        assertThat(refreshed.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(refreshed.getHeaders().get(HttpHeaders.SET_COOKIE)).isNull();
        assertThat(refreshed.getBody().path("user")).isEqualTo(profile);
        assertThat(refreshed.getBody().path("accessToken"))
                .isNotEqualTo(registered.getBody().path("accessToken"));
        assertThat(browser.user(refreshed).get(ME).getBody()).isEqualTo(profile);

        String endedSession = browser.sessionToken();
        assertThat(browser.logout().getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(browser.sessionToken()).isNull();
        assertThat(codeOf(browser.refresh())).isEqualTo(ErrorCode.SESSION_EXPIRED.name());
        browser.useSessionToken(endedSession);
        assertThat(codeOf(browser.refresh())).isEqualTo(ErrorCode.SESSION_EXPIRED.name());

        ResponseEntity<JsonNode> signedIn = browser.login(email.toUpperCase(), PASSWORD);

        assertThat(signedIn.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(signedIn.getBody().path("user")).isEqualTo(profile);
        assertThat(browser.sessionToken()).isNotEqualTo(endedSession);
        assertThat(browser.refresh().getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void theCookieIsOutOfReachForScriptsAndOtherSites() {
        String issued = setCookieOf(browser.register("Ayu", email, PASSWORD));
        String token = browser.sessionToken();
        String cleared = setCookieOf(browser.logout());

        assertThat(token).matches("[A-Za-z0-9_-]{43}");
        assertThat(attributesOf(issued))
                .containsExactlyInAnyOrder(
                        "ledgerx_session=" + token,
                        "Path=/api/v1/auth",
                        "Max-Age=604800",
                        "HttpOnly",
                        "SameSite=Strict");
        assertThat(attributesOf(cleared))
                .containsExactlyInAnyOrder(
                        "ledgerx_session=", "Path=/api/v1/auth", "Max-Age=0", "HttpOnly", "SameSite=Strict");
    }

    @Test
    void theDatabaseHoldsOnlyHashes() {
        UUID userId = browser.user(browser.register("Ayu", email, PASSWORD)).id();
        String token = browser.sessionToken();

        String passwordHash = jdbc.sql("select password_hash from app_user where id = :id")
                .param("id", userId)
                .query(String.class)
                .single();
        assertThat(passwordHash).startsWith("{bcrypt}$2a$10$");
        assertThat(BCrypt.checkpw(PASSWORD, passwordHash.substring("{bcrypt}".length())))
                .isTrue();
        assertThat(jdbc.sql("""
                                select expires_at - created_at = interval '7 days'
                                  from auth_session
                                 where user_id = :id and token_hash = encode(sha256(convert_to(:token, 'UTF8')), 'hex')
                                """)
                        .param("id", userId)
                        .param("token", token)
                        .query(Boolean.class)
                        .single())
                .isTrue();
        assertThat(jdbc.sql("""
                                select to_jsonb(u)::text || to_jsonb(s)::text
                                  from app_user u join auth_session s on s.user_id = u.id
                                 where u.id = :id
                                """).param("id", userId).query(String.class).single())
                .doesNotContain(token, PASSWORD);
    }

    @Test
    void anExpiredOrUnknownSessionCannotBeRefreshed() {
        UUID userId = newUser().id();

        browser.useSessionToken(insertSession(userId, Duration.ofMinutes(1)));
        assertThat(browser.refresh().getStatusCode()).isEqualTo(HttpStatus.OK);

        browser.useSessionToken(insertSession(userId, Duration.ofSeconds(-1)));
        assertThat(codeOf(browser.refresh())).isEqualTo(ErrorCode.SESSION_EXPIRED.name());
        browser.useSessionToken("unknown-" + UUID.randomUUID());
        assertThat(codeOf(browser.refresh())).isEqualTo(ErrorCode.SESSION_EXPIRED.name());

        ResponseEntity<JsonNode> withoutCookie = new Browser(port).refresh();
        assertThat(withoutCookie.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(codeOf(withoutCookie)).isEqualTo(ErrorCode.SESSION_EXPIRED.name());
    }

    @Test
    void signingOutWorksWithoutALiveSession() {
        UUID userId = newUser().id();

        assertThat(browser.logout().getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        for (String token : List.of(insertSession(userId, Duration.ofSeconds(-1)), "unknown-" + UUID.randomUUID())) {
            browser.useSessionToken(token);
            assertThat(browser.logout().getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
            assertThat(browser.sessionToken()).isNull();
        }
    }

    @Test
    void aNewSessionEndsThePreviousOneOfTheSameBrowserOnly() {
        Browser otherBrowser = new Browser(port);
        otherBrowser.register("Ayu", email, PASSWORD);

        browser.login(email, PASSWORD);
        String first = browser.sessionToken();
        browser.login(email, "wrong password");
        assertThat(browser.sessionToken()).as("kept after a failed attempt").isEqualTo(first);
        assertThat(browser.refresh().getStatusCode()).isEqualTo(HttpStatus.OK);
        browser.login(email, PASSWORD);
        String second = browser.sessionToken();
        browser.register("Budi", uniqueEmail(), PASSWORD);
        String third = browser.sessionToken();
        browser.startDemo();

        assertThat(browser.refresh().getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(otherBrowser.refresh().getStatusCode()).isEqualTo(HttpStatus.OK);
        for (String ended : List.of(first, second, third)) {
            browser.useSessionToken(ended);
            assertThat(codeOf(browser.refresh())).isEqualTo(ErrorCode.SESSION_EXPIRED.name());
        }
    }

    /** Clients tend to attach their access token to every request, also when it is the reason why they need a new one. */
    @Test
    void anExpiredAccessTokenBlocksNeitherSessionsNorHealthChecks() {
        UUID userId = browser.user(browser.register("Ayu", email, PASSWORD)).id();
        String expiredToken = new AccessTokens(
                        jwtEncoder, Clock.fixed(Instant.now().minus(Duration.ofHours(1)), ZoneOffset.UTC))
                .issue(userId, Duration.ofMinutes(10), Scopes.WALLET, Scopes.SANDBOX);
        Consumer<HttpHeaders> withExpiredToken = headers -> headers.setBearerAuth(expiredToken);

        assertThat(browser.post("/refresh", Map.of(), withExpiredToken).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(browser.post("/logout", Map.of(), withExpiredToken).getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(browser.post("/login", Map.of("email", email, "password", PASSWORD), withExpiredToken)
                        .getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(browser.user(userId, expiredToken).get("/actuator/health").getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(browser.user(userId, expiredToken)
                        .get("/actuator/health/readiness")
                        .getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(codeOf(browser.user(userId, expiredToken).get(ME))).isEqualTo(ErrorCode.UNAUTHENTICATED.name());
    }

    /** For example because the database was recreated while the signing key stayed the same. */
    @Test
    void anAccessTokenThatOutlivedItsUserIsRefused() {
        ApiUser nobody = as(browser.user(UUID.randomUUID(), null), Scopes.WALLET, Scopes.SANDBOX);

        assertThat(codeOf(nobody.get(ME))).isEqualTo(ErrorCode.UNAUTHENTICATED.name());
        assertThat(codeOf(nobody.get("/api/v1/wallets"))).isEqualTo(ErrorCode.UNAUTHENTICATED.name());
        assertThat(codeOf(nobody.post("/api/v1/sandbox/reset", Map.of()))).isEqualTo(ErrorCode.UNAUTHENTICATED.name());
    }

    @ParameterizedTest
    @ValueSource(strings = {"/register", "/login", "/demo", "/refresh", "/logout"})
    void unknownInputIsRefused(String endpoint) {
        ResponseEntity<JsonNode> response = browser.post(endpoint, Map.of("unexpected", true));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(codeOf(response)).isEqualTo(ErrorCode.MALFORMED_REQUEST.name());
        assertThat(browser.sessionToken()).isNull();
    }

    @Test
    void sessionsNeverGetThePermissionsOfTheSimulationEngine() {
        ResponseEntity<JsonNode> registered = browser.register("Ayu", email, PASSWORD);

        assertThat(scopeOf(registered)).isEqualTo("wallet sandbox");
        assertThat(scopeOf(browser.refresh())).isEqualTo("wallet sandbox");
        assertThat(scopeOf(browser.login(email, PASSWORD))).isEqualTo("wallet sandbox");
        assertThat(scopeOf(browser.startDemo())).isEqualTo("wallet sandbox");
    }

    private String insertSession(UUID userId, Duration remaining) {
        String token = "test-" + UUID.randomUUID();
        jdbc.sql("""
                        insert into auth_session (id, user_id, token_hash, created_at, expires_at)
                        values (gen_random_uuid(), :userId, encode(sha256(convert_to(:token, 'UTF8')), 'hex'),
                                now() - interval '7 days', now() + make_interval(secs => :seconds))
                        """)
                .param("userId", userId)
                .param("token", token)
                .param("seconds", remaining.toSeconds())
                .update();
        return token;
    }

    private String scopeOf(ResponseEntity<JsonNode> session) {
        return jwtDecoder
                .decode(session.getBody().path("accessToken").asString())
                .getClaimAsString("scope");
    }

    private static String uniqueEmail() {
        return UUID.randomUUID() + "@example.com";
    }

    private static String setCookieOf(ResponseEntity<JsonNode> response) {
        assertThat(response.getHeaders().get(HttpHeaders.SET_COOKIE)).hasSize(1);
        return response.getHeaders().getFirst(HttpHeaders.SET_COOKIE);
    }

    /** Without the expiry date, which only repeats the maximum age for old browsers. */
    private static List<String> attributesOf(String setCookie) {
        return List.of(setCookie.split("; ")).stream()
                .filter(attribute -> !attribute.startsWith("Expires="))
                .toList();
    }

    private static String codeOf(ResponseEntity<JsonNode> response) {
        return response.getBody().path("code").asString();
    }
}
