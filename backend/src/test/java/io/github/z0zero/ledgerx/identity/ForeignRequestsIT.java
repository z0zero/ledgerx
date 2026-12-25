package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.testsupport.Browser;
import io.github.z0zero.ledgerx.testsupport.HashesPasswords;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

/**
 * What a page on another site can make a browser send without asking the server first: forms and requests without a content
 * type. None of it may start, replace or end a session.
 */
@HashesPasswords
class ForeignRequestsIT extends IntegrationTest {

    private static final HttpClient HTTP = HttpClient.newHttpClient();

    @ParameterizedTest
    @ValueSource(strings = {"register", "login", "demo", "refresh", "logout"})
    void nothingButJsonReachesTheAuthEndpoints(String endpoint) throws Exception {
        String email = UUID.randomUUID() + "@example.com";
        Browser victim = new Browser(port);
        victim.register("Ayu", email, "correct horse battery");
        String unusedEmail = "unused-" + email;
        String json = switch (endpoint) {
            case "register" ->
                "{\"displayName\":\"Mallory\",\"email\":\"%s\",\"password\":\"correct horse battery\"}"
                        .formatted(unusedEmail);
            case "login" -> "{\"email\":\"%s\",\"password\":\"correct horse battery\"}".formatted(email);
            default -> "{}";
        };

        List<HttpResponse<String>> responses = List.of(
                send(victim, endpoint, "text/plain", json),
                send(victim, endpoint, "application/x-www-form-urlencoded", json),
                send(victim, endpoint, "multipart/form-data; boundary=x", json),
                send(victim, endpoint, null, json),
                send(victim, endpoint, null, ""),
                send(victim, endpoint, "application/json", ""));

        assertThat(responses).extracting(HttpResponse::statusCode).containsExactly(415, 415, 415, 415, 415, 400);
        assertThat(responses)
                .allSatisfy(response -> assertThat(response.headers().allValues(HttpHeaders.SET_COOKIE))
                        .isEmpty());
        assertThat(victim.refresh().getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(jdbc.sql("select count(*) from app_user where email = :email")
                        .param("email", unusedEmail)
                        .query(Long.class)
                        .single())
                .isZero();
    }

    private HttpResponse<String> send(Browser victim, String endpoint, String contentType, String body)
            throws IOException, InterruptedException {
        HttpRequest.Builder request = HttpRequest.newBuilder(
                        URI.create("http://127.0.0.1:" + port + "/api/v1/auth/" + endpoint))
                .header(HttpHeaders.COOKIE, Browser.SESSION_COOKIE + "=" + victim.sessionToken())
                .POST(body.isEmpty() ? BodyPublishers.noBody() : BodyPublishers.ofString(body));
        if (contentType != null) {
            request.header(HttpHeaders.CONTENT_TYPE, contentType);
        }
        return HTTP.send(request.build(), BodyHandlers.ofString());
    }
}
