package io.github.z0zero.ledgerx.shared.web;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.io.IOException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

class ProblemResponsesIT extends IntegrationTest {

    @Test
    void describesAMissingTokenAsAProblemWithRequestId() {
        assertProblem(anonymous().get("/api/v1/activity"), ErrorCode.UNAUTHENTICATED);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/",
                "/error",
                "/actuator",
                "/actuator/env",
                "/actuator/metrics",
                "/actuator/prometheus",
                "/.well-known/oauth-protected-resource"
            })
    void nothingIsPublicByAccident(String address) {
        assertProblem(anonymous().get(address), ErrorCode.UNAUTHENTICATED);
        assertProblem(newUser().get(address), ErrorCode.ACCESS_DENIED);
    }

    @Test
    void describesAMissingScopeAsAProblem() {
        assertProblem(newUser("unrelated").get("/api/v1/activity"), ErrorCode.ACCESS_DENIED);
    }

    @Test
    void describesFrameworkErrorsAsProblems() {
        ApiUser user = newUser();

        assertProblem(user.get("/api/v1/unknown"), ErrorCode.NOT_FOUND);
        assertProblem(
                user.send(HttpMethod.PUT, "/api/v1/activity", Map.of(), headers -> {}), ErrorCode.METHOD_NOT_ALLOWED);
        assertProblem(user.get("/api/v1/activity?limit=0"), ErrorCode.VALIDATION_FAILED);
        assertProblem(user.get("/api/v1/activity?limit=many"), ErrorCode.VALIDATION_FAILED);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/api/v1/ledger/transactions?query=%ff",
                "/actuator/health?anything=%ff",
                "/api/v1/activity;limit=5"
            })
    void explainsThatAnAddressCannotBeRead(String address) {
        assertProblem(newUser().getUnencoded(address), ErrorCode.MALFORMED_REQUEST);
    }

    /** The web server notices this itself and does not ask a controller. */
    @Test
    void explainsThatTheBodyEndedTooEarly() throws IOException {
        try (Socket connection = new Socket("localhost", port)) {
            connection.getOutputStream().write("""
                    POST /api/v1/auth/login HTTP/1.1
                    Host: localhost
                    Content-Type: application/json
                    Content-Length: 100

                    {""".replace("\n", "\r\n").getBytes(StandardCharsets.US_ASCII));
            connection.shutdownOutput();

            assertThat(connection.getInputStream())
                    .asString(StandardCharsets.UTF_8)
                    .contains("HTTP/1.1 400", "X-Request-Id: req_", "Content-Type: application/problem+json")
                    .contains("\"code\":\"MALFORMED_REQUEST\"", "\"instance\":\"/api/v1/auth/login\"");
        }
    }

    /** Also keeps forms on other sites away, because they cannot send JSON. */
    @ParameterizedTest
    @ValueSource(
            strings = {
                "text/plain",
                "application/x-www-form-urlencoded",
                "multipart/form-data",
                "application/*+json",
                "*/*"
            })
    void everyOperationWithABodyAcceptsNothingButJson(String contentType) {
        ApiUser user = newUser();
        List<String> paths = user.get("/v3/api-docs").getBody().path("paths").properties().stream()
                .filter(path -> path.getValue().has("post"))
                .map(path -> path.getKey().replace("{id}", Ids.next().toString()))
                .toList();

        assertThat(paths).hasSizeGreaterThan(5).allSatisfy(path -> {
            ResponseEntity<JsonNode> response = user.send(
                    HttpMethod.POST, path, "{}", headers -> headers.set(HttpHeaders.CONTENT_TYPE, contentType));
            assertProblem(response, ErrorCode.UNSUPPORTED_MEDIA_TYPE);
        });
    }

    @Test
    void ignoresRequestIdsChosenByClients() {
        ResponseEntity<JsonNode> response = newUser()
                .send(HttpMethod.PUT, "/api/v1/activity", Map.of(), headers -> headers.set(RequestId.HEADER, "forged"));

        assertThat(response.getHeaders().getFirst(RequestId.HEADER)).matches("req_[0-9a-f]{12}");
    }

    private static void assertProblem(ResponseEntity<JsonNode> response, ErrorCode expected) {
        JsonNode body = response.getBody();
        assertThat(response.getStatusCode()).isEqualTo(expected.status());
        assertThat(response.getHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(body.path("code").asString()).isEqualTo(expected.name());
        assertThat(body.path("status").asInt()).isEqualTo(expected.status().value());
        assertThat(body.path("requestId").asString())
                .isEqualTo(response.getHeaders().getFirst(RequestId.HEADER));
    }
}
