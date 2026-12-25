package io.github.z0zero.ledgerx.shared.web.openapi;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.swagger.v3.core.converter.AnnotatedType;
import io.swagger.v3.core.converter.ModelConverters;
import io.swagger.v3.core.converter.ResolvedSchema;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.examples.Example;
import io.swagger.v3.oas.models.headers.Header;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.IntegerSchema;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.responses.ApiResponses;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

/** Describes error responses. Operations that fail in the same way share one description. */
class ProblemResponses {

    private static final Set<HttpStatus> RETRYABLE =
            Set.of(HttpStatus.TOO_MANY_REQUESTS, HttpStatus.SERVICE_UNAVAILABLE);

    private final Components components;

    ProblemResponses(Components components) {
        this.components = components;
        ResolvedSchema problem =
                ModelConverters.getInstance(true).resolveAsResolvedSchema(new AnnotatedType(Problem.class));
        problem.referencedSchemas.forEach((name, schema) -> {
            ApiDocumentCustomizer.requireAllMembers(schema);
            components.addSchemas(name, schema);
        });
        // One of the schemas above, but not all of its members are always there.
        problem.schema.setRequired(Problem.ALWAYS_PRESENT);
        components.addHeaders(
                HttpHeaders.RETRY_AFTER,
                new Header()
                        .description("Seconds to wait before the next attempt.")
                        .required(true)
                        .schema(new IntegerSchema()));
    }

    /** Adds one response per status. What a controller already says about that status is kept. */
    void add(ApiResponses responses, Set<ErrorCode> codes) {
        Map<HttpStatus, List<ErrorCode>> codesByStatus =
                codes.stream().collect(Collectors.groupingBy(ErrorCode::status));
        codesByStatus.forEach((status, sameStatus) -> {
            String key = String.valueOf(status.value());
            ApiResponse declared = responses.get(key);
            if (declared == null) {
                responses.addApiResponse(key, new ApiResponse().$ref(share(status, sameStatus)));
            } else {
                describe(declared, status, sameStatus);
            }
        });
    }

    private String share(HttpStatus status, List<ErrorCode> codes) {
        String name = codes.stream().map(ErrorCode::name).collect(Collectors.joining("_OR_"));
        components.addResponses(name, describe(new ApiResponse(), status, codes));
        return name;
    }

    private static ApiResponse describe(ApiResponse response, HttpStatus status, List<ErrorCode> codes) {
        MediaType problem = new MediaType().schema(new Schema<ProblemDetail>().$ref("Problem"));
        codes.forEach(code -> problem.addExamples(code.name(), new Example().value(exampleOf(code))));
        response.description(codes.stream().map("`%s`"::formatted).collect(Collectors.joining(", ")))
                .content(new Content()
                        .addMediaType(org.springframework.http.MediaType.APPLICATION_PROBLEM_JSON_VALUE, problem));
        if (RETRYABLE.contains(status)) {
            response.addHeaderObject(HttpHeaders.RETRY_AFTER, new Header().$ref(HttpHeaders.RETRY_AFTER));
        }
        return response;
    }

    private static Map<String, Object> exampleOf(ErrorCode code) {
        Map<String, Object> problem = new LinkedHashMap<>();
        problem.put("type", code.type());
        problem.put("title", code.title());
        problem.put("status", code.status().value());
        problem.put("detail", code.title() + ".");
        problem.put("instance", "/api/v1/...");
        problem.put("code", code.name());
        problem.put("requestId", ApiDocumentCustomizer.EXAMPLE_REQUEST_ID);
        return problem;
    }
}
