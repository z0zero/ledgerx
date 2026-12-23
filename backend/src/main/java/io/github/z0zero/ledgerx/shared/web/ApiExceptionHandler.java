package io.github.z0zero.ledgerx.shared.web;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;
import org.apache.tomcat.util.http.InvalidParameterException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.MessageSourceResolvable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.validation.method.ParameterValidationResult;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DatabindException;
import tools.jackson.databind.exc.UnrecognizedPropertyException;

/** Turns every failure into a problem response with a stable code. Internal details stay in the log. */
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    private final Problems problems;

    ApiExceptionHandler(Problems problems) {
        this.problems = problems;
    }

    record FieldProblem(String field, String message) {}

    @ExceptionHandler
    ResponseEntity<ProblemDetail> handle(ApiException exception, HttpServletRequest request) {
        ProblemDetail problem = problems.create(exception.code(), exception.getMessage(), request);
        exception.properties().forEach(problem::setProperty);
        return respond(exception.code(), problem, exception.retryAfter());
    }

    @ExceptionHandler
    ResponseEntity<ProblemDetail> handle(MethodArgumentTypeMismatchException exception, HttpServletRequest request) {
        return respondInvalid(List.of(new FieldProblem(exception.getName(), "has an invalid value")), request);
    }

    /** Reading any parameter fails if one of them is not encoded correctly, for example {@code ?query=%ff}. */
    @ExceptionHandler
    ResponseEntity<ProblemDetail> handle(InvalidParameterException exception, HttpServletRequest request) {
        ProblemDetail problem = problems.create(
                ErrorCode.MALFORMED_REQUEST, "The parameters in the address are not encoded correctly.", request);
        return respond(ErrorCode.MALFORMED_REQUEST, problem, null);
    }

    /** Left to Spring Security, which knows whether the caller is anonymous or lacks a permission. */
    @ExceptionHandler
    ResponseEntity<ProblemDetail> handle(AccessDeniedException exception) {
        throw exception;
    }

    @ExceptionHandler
    ResponseEntity<ProblemDetail> handleUnexpected(Exception exception, HttpServletRequest request) {
        if (DatabaseContention.isCauseOf(exception)) {
            log.warn("Gave up waiting for the database: {}", exception.getMessage());
            ProblemDetail problem = problems.create(
                    ErrorCode.TEMPORARILY_UNAVAILABLE,
                    "Too many requests are waiting for the same data. Nothing was changed. Send the request again.",
                    request);
            return respond(ErrorCode.TEMPORARILY_UNAVAILABLE, problem, Duration.ofSeconds(1));
        }
        log.error("Unexpected failure", exception);
        ProblemDetail problem = problems.create(
                ErrorCode.INTERNAL_ERROR,
                "Something went wrong on our side. Use the request id to find the details in the log.",
                request);
        return respond(ErrorCode.INTERNAL_ERROR, problem, null);
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException exception, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        List<FieldProblem> errors = exception.getBindingResult().getAllErrors().stream()
                .map(error -> error instanceof FieldError field
                        ? new FieldProblem(field.getField(), field.getDefaultMessage())
                        : new FieldProblem(error.getObjectName(), error.getDefaultMessage()))
                .sorted(Comparator.comparing(FieldProblem::field))
                .toList();
        return asObject(respondInvalid(errors, servletRequest(request)));
    }

    @Override
    protected ResponseEntity<Object> handleHandlerMethodValidationException(
            HandlerMethodValidationException exception,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        List<FieldProblem> errors = exception.getParameterValidationResults().stream()
                .flatMap(ApiExceptionHandler::toFieldProblems)
                .toList();
        return asObject(respondInvalid(errors, servletRequest(request)));
    }

    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException exception, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        HttpServletRequest servletRequest = servletRequest(request);
        String detail = switch (exception.getCause()) {
            case UnrecognizedPropertyException unknown -> "Unknown property '%s'.".formatted(unknown.getPropertyName());
            case DatabindException invalid
            when !invalid.getPath().isEmpty() ->
                "Property '%s' has an invalid value or type.".formatted(pathOf(invalid));
            case JacksonException ignored -> "The request body is not valid JSON.";
            case null, default -> "The request body is missing or unreadable.";
        };
        ProblemDetail problem = problems.create(ErrorCode.MALFORMED_REQUEST, detail, servletRequest);
        return asObject(respond(ErrorCode.MALFORMED_REQUEST, problem, null));
    }

    /** Covers the remaining framework exceptions, for example unknown routes and unsupported methods. */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception exception, Object body, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        ErrorCode code = switch (status.value()) {
            case 404 -> ErrorCode.NOT_FOUND;
            case 405 -> ErrorCode.METHOD_NOT_ALLOWED;
            case 406 -> ErrorCode.NOT_ACCEPTABLE;
            case 415 -> ErrorCode.UNSUPPORTED_MEDIA_TYPE;
            default -> status.is4xxClientError() ? ErrorCode.MALFORMED_REQUEST : ErrorCode.INTERNAL_ERROR;
        };
        if (code == ErrorCode.INTERNAL_ERROR) {
            log.error("Unexpected framework failure", exception);
        }
        String detail = switch (code) {
            case NOT_FOUND -> "This resource does not exist.";
            case INTERNAL_ERROR -> "Something went wrong on our side.";
            default -> code.title() + ".";
        };
        ProblemDetail problem = problems.create(code, detail, servletRequest(request));
        return ResponseEntity.status(code.status())
                .headers(headers)
                .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .body(problem);
    }

    private ResponseEntity<ProblemDetail> respondInvalid(List<FieldProblem> errors, HttpServletRequest request) {
        ProblemDetail problem =
                problems.create(ErrorCode.VALIDATION_FAILED, "Check the highlighted fields and try again.", request);
        problem.setProperty("errors", errors);
        return respond(ErrorCode.VALIDATION_FAILED, problem, null);
    }

    private static ResponseEntity<ProblemDetail> respond(ErrorCode code, ProblemDetail problem, Duration retryAfter) {
        ResponseEntity.BodyBuilder response =
                ResponseEntity.status(code.status()).contentType(MediaType.APPLICATION_PROBLEM_JSON);
        if (retryAfter != null) {
            response.header(HttpHeaders.RETRY_AFTER, String.valueOf(Math.max(1, retryAfter.toSeconds())));
        }
        return response.body(problem);
    }

    private static Stream<FieldProblem> toFieldProblems(ParameterValidationResult result) {
        String parameter = result.getMethodParameter().getParameterName();
        return result.getResolvableErrors().stream()
                .map(MessageSourceResolvable::getDefaultMessage)
                .map(message -> new FieldProblem(parameter, message));
    }

    private static String pathOf(DatabindException exception) {
        return exception.getPath().stream()
                .map(reference -> reference.getPropertyName() == null
                        ? "[" + reference.getIndex() + "]"
                        : reference.getPropertyName())
                .reduce((parent, child) -> parent + "." + child)
                .orElse("");
    }

    private static HttpServletRequest servletRequest(WebRequest request) {
        return ((ServletWebRequest) request).getRequest();
    }

    private static ResponseEntity<Object> asObject(ResponseEntity<ProblemDetail> response) {
        return ResponseEntity.status(response.getStatusCode())
                .headers(response.getHeaders())
                .body(response.getBody());
    }
}
