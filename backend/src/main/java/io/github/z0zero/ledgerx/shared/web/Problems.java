package io.github.z0zero.ledgerx.shared.web;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import org.jspecify.annotations.Nullable;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Builds the RFC 9457 problem responses of the API, for controllers as well as for servlet filters. */
@Component
public class Problems {

    private static final String CODE_ATTRIBUTE = Problems.class.getName() + ".code";

    private final JsonMapper jsonMapper;

    Problems(JsonMapper jsonMapper) {
        this.jsonMapper = jsonMapper;
    }

    /** The code of the problem a request was answered with, or null if there was none. */
    public static @Nullable ErrorCode codeOf(HttpServletRequest request) {
        return (ErrorCode) request.getAttribute(CODE_ATTRIBUTE);
    }

    public ProblemDetail create(ErrorCode code, String detail, HttpServletRequest request) {
        request.setAttribute(CODE_ATTRIBUTE, code);
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(code.status(), detail);
        problem.setType(URI.create(code.type()));
        problem.setTitle(code.title());
        problem.setInstance(addressOf(request));
        problem.setProperty("code", code.name());
        problem.setProperty("requestId", RequestId.of(request));
        return problem;
    }

    /** Null if the address does not follow the standard. Web servers are less strict and accept {@code //}, for example. */
    private static @Nullable URI addressOf(HttpServletRequest request) {
        Object addressBeforeForwarding = request.getAttribute(RequestDispatcher.ERROR_REQUEST_URI);
        try {
            return new URI(
                    addressBeforeForwarding == null ? request.getRequestURI() : addressBeforeForwarding.toString());
        } catch (URISyntaxException exception) {
            return null;
        }
    }

    /** Writes a problem from a place where no message converter runs, such as the security filter chain. */
    public void write(ErrorCode code, String detail, HttpServletRequest request, HttpServletResponse response)
            throws IOException {
        response.setStatus(code.status().value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        jsonMapper.writeValue(response.getOutputStream(), create(code, detail, request));
    }
}
