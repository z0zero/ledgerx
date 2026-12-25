package io.github.z0zero.ledgerx.sandbox.simulation;

/** Measured times as the API reports them: milliseconds with the precision of a microsecond. */
final class Milliseconds {

    private Milliseconds() {}

    static double of(long nanoseconds) {
        return Math.round(nanoseconds / 1_000.0) / 1_000.0;
    }
}
