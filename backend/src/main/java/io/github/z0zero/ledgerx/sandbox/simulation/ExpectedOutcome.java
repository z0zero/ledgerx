package io.github.z0zero.ledgerx.sandbox.simulation;

import org.jspecify.annotations.Nullable;

/**
 * How a run of a correct LedgerX ends.
 *
 * @param determinable false if the result depends on the order in which the transfers happen to run
 * @param basis what the prediction rests on, as a sentence for people
 */
record ExpectedOutcome(
        boolean determinable,
        String basis,
        @Nullable OutcomeCounts counts,
        @Nullable FinalBalances finalBalances) {

    /** @param sentence what else has to happen */
    ExpectedOutcome andThen(String sentence) {
        return new ExpectedOutcome(determinable, basis + sentence, counts, finalBalances);
    }
}
