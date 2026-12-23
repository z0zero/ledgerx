package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.LedgerEntry;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * A response and what it says. A broken API may answer with anything, so whatever cannot be read is absent.
 *
 * @param replayed whether the response claims to repeat an earlier one
 * @param code the error code of a problem response
 * @param transactionId the ledger transaction that a payment was answered with
 * @param amount the amount of that transaction
 * @param available the balance that was too low, null unless the payment was declined
 * @param entries the ledger entries of that transaction, empty if the answer names none
 * @param entriesWritten the partial work that a simulated crash interrupted
 */
record Answer(
        ReceivedResponse response,
        boolean replayed,
        @Nullable String code,
        @Nullable UUID transactionId,
        @Nullable Long amount,
        @Nullable Long available,
        List<LedgerEntry> entries,
        @Nullable Integer entriesWritten) {

    /** The members of interest, from a transaction as well as from a problem. */
    private record Body(
            @Nullable UUID id,
            @Nullable Long amount,
            @Nullable List<LedgerEntry> entries,
            @Nullable String code,
            @Nullable UUID transactionId,
            @Nullable Long requested,
            @Nullable Long available,
            @Nullable Integer entriesWritten) {

        static final Body UNREADABLE = new Body(null, null, null, null, null, null, null, null);
    }

    static Answer of(ReceivedResponse response, JsonMapper json) {
        Body body = read(response.body(), json);
        boolean created = response.status() == 201;
        return new Answer(
                response,
                HttpHeader.valueOf(HttpHeader.IDEMPOTENCY_REPLAYED, response.headers()) != null,
                body.code(),
                created ? body.id() : body.transactionId(),
                created ? body.amount() : body.requested(),
                body.available(),
                body.entries() == null ? List.of() : body.entries(),
                body.entriesWritten());
    }

    private static Body read(@Nullable String text, JsonMapper json) {
        if (text == null) {
            return Body.UNREADABLE;
        }
        try {
            Body body = json.readerFor(Body.class)
                    .without(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .readValue(text);
            return body == null ? Body.UNREADABLE : body;
        } catch (JacksonException exception) {
            return Body.UNREADABLE;
        }
    }

    int status() {
        return response.status();
    }

    boolean is(int status, String code) {
        return status() == status && code.equals(this.code);
    }
}
