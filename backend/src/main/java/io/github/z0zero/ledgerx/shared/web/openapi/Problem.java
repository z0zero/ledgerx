package io.github.z0zero.ledgerx.shared.web.openapi;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/**
 * Describes the members of a problem response. What the application sends is Spring's {@code ProblemDetail}, whose additional
 * members are entries of a map and therefore invisible to the document.
 */
@Schema(description = "An error response as defined by RFC 9457. Members that do not apply to a problem are left out.")
record Problem(
        @Schema(description = "Identifies the kind of problem.")
        String type,

        @Schema(description = "Names the kind of problem.") String title,

        int status,

        @Schema(description = "Explains this occurrence to a person.")
        String detail,

        @Schema(description = "Path of the request.") String instance,

        @Schema(description = "Identifies the kind of problem for a program. Codes do not change.")
        ErrorCode code,

        @Schema(description = "Identifies the request in the log of the application.")
        String requestId,

        @Schema(description = "Invalid parts of the request. Only for `VALIDATION_FAILED`.")
        List<InvalidField> errors,

        @Schema(description = "The transaction that records the decision. Only for `INSUFFICIENT_FUNDS`.")
        UUID transactionId,

        @Schema(description = "Amount of the transfer. Only for `INSUFFICIENT_FUNDS`.")
        Long requested,

        @Schema(description = "Balance at the moment of the decision. Only for `INSUFFICIENT_FUNDS`.")
        Long available,

        @Schema(description = "Ledger entries that were written and then rolled back. Only for `INJECTED_FAULT`.")
        Integer entriesWritten) {

    static final List<String> ALWAYS_PRESENT =
            List.of("type", "title", "status", "detail", "instance", "code", "requestId");

    record InvalidField(
            @Schema(description = "Name of a parameter, or path of a property in the body.")
            String field,

            String message) {}
}
