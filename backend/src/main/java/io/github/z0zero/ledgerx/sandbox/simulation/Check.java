package io.github.z0zero.ledgerx.sandbox.simulation;

import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.Nullable;

/**
 * One comparison of what should be with what is.
 *
 * @param passed null if nothing was predicted, so there was nothing to compare
 * @param expected a number for counts and amounts, a word for states, null if nothing was predicted
 * @param actual a number for counts and amounts, a word for states
 */
record Check(
        CheckCode code,
        String label,
        @Nullable Boolean passed,
        Unit unit,

        @Schema(oneOf = {Long.class, String.class}) @Nullable
        Object expected,

        @Schema(oneOf = {Long.class, String.class}) Object actual) {

    enum Unit {
        COUNT,
        RUPIAH,
        STATE
    }

    static Check count(CheckCode code, String label, @Nullable Long expected, long actual) {
        return comparing(code, label, Unit.COUNT, expected, actual);
    }

    static Check rupiah(CheckCode code, String label, @Nullable Long expected, long actual) {
        return comparing(code, label, Unit.RUPIAH, expected, actual);
    }

    static Check state(CheckCode code, String label, String expected, String actual) {
        return comparing(code, label, Unit.STATE, expected, actual);
    }

    private static Check comparing(CheckCode code, String label, Unit unit, @Nullable Object expected, Object actual) {
        return new Check(code, label, expected == null ? null : expected.equals(actual), unit, expected, actual);
    }
}
