package io.github.z0zero.ledgerx.shared.web;

import io.swagger.v3.oas.annotations.Hidden;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Describes failures that the web server notices outside of the controllers, such as a body that ends too early. */
@Hidden
@RestController
class FailedRequestController implements ErrorController {

    private final Problems problems;

    FailedRequestController(Problems problems) {
        this.problems = problems;
    }

    @RequestMapping("/error")
    ResponseEntity<ProblemDetail> describe(HttpServletRequest request) {
        ErrorCode code = ErrorCode.closestTo((int) request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE));
        String detail = code == ErrorCode.INTERNAL_ERROR
                ? "Something went wrong on our side."
                : "The request is incomplete or does not follow the HTTP standard.";
        return ResponseEntity.status(code.status())
                .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .body(problems.create(code, detail, request));
    }
}
