package io.github.z0zero.ledgerx.sandbox;

import io.github.z0zero.ledgerx.identity.Session;
import io.github.z0zero.ledgerx.identity.SessionCookie;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.shared.web.ApiErrors;
import io.github.z0zero.ledgerx.shared.web.EmptyRequest;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.RequestId;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Requires a JSON body like the other auth endpoints, so a foreign page cannot replace the session of a visitor. */
@RestController
@ConditionalOnSandbox
@RequestMapping(path = "/api/v1/auth/demo", consumes = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Authentication")
class DemoController {

    private final DemoAccess demo;

    DemoController(DemoAccess demo) {
        this.demo = demo;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            operationId = "startDemo",
            summary = "Start a demo session",
            description =
                    "Creates a new user with two wallets, one of them funded. The response sets the session cookie.")
    @ApiErrors(ErrorCode.RATE_LIMITED)
    Session startDemo(@RequestBody EmptyRequest body, HttpServletRequest request, HttpServletResponse response) {
        return demo.start(SessionCookie.tokenIn(request), RequestId.of(request)).deliver(response);
    }
}
