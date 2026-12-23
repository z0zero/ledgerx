package io.github.z0zero.ledgerx.shared.web;

import java.util.Locale;
import org.springframework.http.HttpStatus;

/** Machine-readable error codes of the public API. Clients branch on the code, never on the text. */
public enum ErrorCode {
    VALIDATION_FAILED(HttpStatus.BAD_REQUEST, "Validation failed"),
    MALFORMED_REQUEST(HttpStatus.BAD_REQUEST, "Malformed request"),
    IDEMPOTENCY_KEY_REQUIRED(HttpStatus.BAD_REQUEST, "Idempotency key required"),
    SAME_WALLET_TRANSFER(HttpStatus.BAD_REQUEST, "Source and destination are the same wallet"),
    UNAUTHENTICATED(HttpStatus.UNAUTHORIZED, "Authentication required"),
    INVALID_CREDENTIALS(HttpStatus.UNAUTHORIZED, "Invalid credentials"),
    SESSION_EXPIRED(HttpStatus.UNAUTHORIZED, "Session expired"),
    ACCESS_DENIED(HttpStatus.FORBIDDEN, "Access denied"),
    NOT_FOUND(HttpStatus.NOT_FOUND, "Not found"),
    WALLET_NOT_FOUND(HttpStatus.NOT_FOUND, "Wallet not found"),
    TRANSACTION_NOT_FOUND(HttpStatus.NOT_FOUND, "Transaction not found"),
    SIMULATION_NOT_FOUND(HttpStatus.NOT_FOUND, "Simulation not found"),
    METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "Method not allowed"),
    NOT_ACCEPTABLE(HttpStatus.NOT_ACCEPTABLE, "Not acceptable"),
    UNSUPPORTED_MEDIA_TYPE(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Unsupported media type"),
    EMAIL_ALREADY_REGISTERED(HttpStatus.CONFLICT, "Email already registered"),
    WALLET_NAME_TAKEN(HttpStatus.CONFLICT, "Wallet name already used"),
    WALLET_LIMIT_REACHED(HttpStatus.CONFLICT, "Wallet limit reached"),
    SIMULATION_IN_PROGRESS(HttpStatus.CONFLICT, "Simulation in progress"),
    SIMULATION_WALLET(HttpStatus.CONFLICT, "Simulation wallet"),
    INSUFFICIENT_FUNDS(HttpStatus.UNPROCESSABLE_CONTENT, "Insufficient funds"),
    BALANCE_LIMIT_EXCEEDED(HttpStatus.UNPROCESSABLE_CONTENT, "Balance limit exceeded"),
    IDEMPOTENCY_KEY_REUSED(HttpStatus.UNPROCESSABLE_CONTENT, "Idempotency key reused"),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "Too many requests"),
    SANDBOX_BUSY(HttpStatus.TOO_MANY_REQUESTS, "Sandbox busy"),
    INJECTED_FAULT(HttpStatus.INTERNAL_SERVER_ERROR, "Simulated failure"),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "Internal error"),
    TEMPORARILY_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "Temporarily unavailable");

    private final HttpStatus status;
    private final String title;

    ErrorCode(HttpStatus status, String title) {
        this.status = status;
        this.title = title;
    }

    /** The code for a failure that the framework or the web server describes with nothing but a status. */
    static ErrorCode closestTo(int status) {
        return switch (status) {
            case 404 -> NOT_FOUND;
            case 405 -> METHOD_NOT_ALLOWED;
            case 406 -> NOT_ACCEPTABLE;
            case 415 -> UNSUPPORTED_MEDIA_TYPE;
            default -> status < 500 ? MALFORMED_REQUEST : INTERNAL_ERROR;
        };
    }

    public HttpStatus status() {
        return status;
    }

    public String title() {
        return title;
    }

    public String type() {
        return "urn:ledgerx:problem:" + name().toLowerCase(Locale.ROOT).replace('_', '-');
    }
}
