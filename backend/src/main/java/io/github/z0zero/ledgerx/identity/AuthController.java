package io.github.z0zero.ledgerx.identity;

import io.github.z0zero.ledgerx.shared.web.ApiErrors;
import io.github.z0zero.ledgerx.shared.web.EmptyRequest;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.SingleLine;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.Locale;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Accepts JSON only and insists on a body, even an empty object. Browsers never send such a request to another site without
 * asking first, so a foreign page can neither sign a visitor in nor out.
 */
@RestController
@RequestMapping(path = "/api/v1/auth", consumes = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Authentication")
class AuthController {

    private final PasswordAccess access;
    private final Sessions sessions;
    private final SessionCookie cookie;

    AuthController(PasswordAccess access, Sessions sessions, SessionCookie cookie) {
        this.access = access;
        this.sessions = sessions;
        this.cookie = cookie;
    }

    record RegisterRequest(
            @NotBlank(message = "Enter your name.") @Size(max = 60, message = "Use at most 60 characters.") @SingleLine
            String displayName,

            @EmailAddress @Schema(format = "email", maxLength = 254)
            String email,

            @NewPassword
            @Schema(format = "password", minLength = Passwords.MIN_CHARACTERS, maxLength = Passwords.MAX_BYTES)
            String password) {

        RegisterRequest {
            displayName = displayName == null ? null : displayName.strip();
            email = normalized(email);
        }

        /** Without personal data and password: the framework prints request bodies when debug logging is on. */
        @Override
        public String toString() {
            return "RegisterRequest";
        }
    }

    record LoginRequest(
            @EmailAddress @Schema(format = "email", maxLength = 254)
            String email,

            @NotEmpty(message = "Enter your password.") @Schema(format = "password")
            String password) {

        LoginRequest {
            email = normalized(email);
        }

        @Override
        public String toString() {
            return "LoginRequest";
        }
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            operationId = "register",
            summary = "Create an account and sign in",
            description = "The response sets the session cookie, which only the endpoints below this path receive.")
    @ApiErrors({ErrorCode.EMAIL_ALREADY_REGISTERED, ErrorCode.RATE_LIMITED})
    Session register(
            @Valid @RequestBody RegisterRequest body, HttpServletRequest request, HttpServletResponse response) {
        return access.register(body.email(), body.displayName(), body.password(), SessionCookie.tokenIn(request))
                .deliver(response);
    }

    @PostMapping("/login")
    @Operation(
            operationId = "login",
            summary = "Sign in with an email address and a password",
            description = "The response sets the session cookie. After ten failures an address has to wait.")
    @ApiErrors({ErrorCode.INVALID_CREDENTIALS, ErrorCode.RATE_LIMITED})
    Session login(@Valid @RequestBody LoginRequest body, HttpServletRequest request, HttpServletResponse response) {
        return access.signIn(body.email(), body.password(), SessionCookie.tokenIn(request))
                .deliver(response);
    }

    @PostMapping("/refresh")
    @Operation(
            operationId = "refresh",
            summary = "Get a new access token",
            description =
                    "Authenticated by the session cookie, which stays valid until it expires or the user signs out.")
    @ApiErrors(ErrorCode.SESSION_EXPIRED)
    Session refresh(@RequestBody EmptyRequest body, HttpServletRequest request) {
        return sessions.refresh(SessionCookie.tokenIn(request));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(operationId = "logout", summary = "Sign out", description = "Succeeds without a session too.")
    void logout(@RequestBody EmptyRequest body, HttpServletRequest request, HttpServletResponse response) {
        sessions.end(SessionCookie.tokenIn(request));
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.cleared().toString());
    }

    private static String normalized(String email) {
        return email == null ? null : email.strip().toLowerCase(Locale.ROOT);
    }
}
