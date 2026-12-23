package io.github.z0zero.ledgerx.shared.web;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.JsonNode;

class ProblemResponsesIT extends IntegrationTest {

    @Test
    void describesAMissingTokenAsAProblemWithRequestId() {
        assertProblem(anonymous().get("/api/v1/activity"), ErrorCode.UNAUTHENTICATED);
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
