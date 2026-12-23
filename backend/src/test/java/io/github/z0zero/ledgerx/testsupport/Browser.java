package io.github.z0zero.ledgerx.testsupport;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpCookie;
import java.net.URI;
import java.net.http.HttpClient;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;

/**
 * Signs people in and out through the API. The cookie store follows the attributes of the session cookie like a browser does:
 * it returns the cookie only to the path it was set for and drops it only if the server clears it correctly.
 */
public final class Browser {

    public static final String SESSION_COOKIE = "ledgerx_session";

    private static final String AUTH_PATH = "/api/v1/auth";

    private final int port;
    private final URI authEndpoints;
    private final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
    private final RestClient client;

    public Browser(int port) {
        this.port = port;
        this.authEndpoints = URI.create("http://127.0.0.1:" + port + AUTH_PATH);
        this.client = RestClient.builder()
                .baseUrl(authEndpoints)
                .requestFactory(new JdkClientHttpRequestFactory(
                        HttpClient.newBuilder().cookieHandler(cookies).build()))
                .defaultStatusHandler(HttpStatusCode::isError, (request, response) -> {})
                .build();
    }

    public ResponseEntity<JsonNode> startDemo() {
        return post("/demo", Map.of());
    }

    public ResponseEntity<JsonNode> register(String displayName, String email, String password) {
        return post("/register", Map.of("displayName", displayName, "email", email, "password", password));
    }

    public ResponseEntity<JsonNode> login(String email, String password) {
        return post("/login", Map.of("email", email, "password", password));
    }

    public ResponseEntity<JsonNode> refresh() {
        return post("/refresh", Map.of());
    }

    public ResponseEntity<JsonNode> logout() {
        return post("/logout", Map.of());
    }

    /** Posts to an auth endpoint, together with the session cookie if there is one. */
    public ResponseEntity<JsonNode> post(String endpoint, Object body) {
        return post(endpoint, body, headers -> {});
    }

    public ResponseEntity<JsonNode> post(String endpoint, Object body, Consumer<HttpHeaders> headers) {
        return client.post()
                .uri(endpoint)
                .contentType(MediaType.APPLICATION_JSON)
                .headers(headers)
                .body(body)
                .retrieve()
                .toEntity(JsonNode.class);
    }

    /** The token in the session cookie, or null without a session. */
    public String sessionToken() {
        return cookies.getCookieStore().get(authEndpoints).stream()
                .filter(cookie -> cookie.getName().equals(SESSION_COOKIE))
                .map(HttpCookie::getValue)
                .findFirst()
                .orElse(null);
    }

    /** Replaces the session cookie by hand. */
    public void useSessionToken(String token) {
        HttpCookie cookie = new HttpCookie(SESSION_COOKIE, token);
        cookie.setDomain(authEndpoints.getHost());
        cookie.setPath(AUTH_PATH);
        cookie.setVersion(0);
        cookies.getCookieStore().add(authEndpoints, cookie);
    }

    /** Calls the API with the access token from a session response. */
    public ApiUser user(ResponseEntity<JsonNode> session) {
        JsonNode body = session.getBody();
        return user(
                UUID.fromString(body.path("user").path("id").asString()),
                body.path("accessToken").asString());
    }

    public ApiUser user(UUID id, String accessToken) {
        return new ApiUser(id, null, accessToken, port);
    }
}
