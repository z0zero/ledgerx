package io.github.z0zero.ledgerx.sandbox.simulation;

import java.util.Map;

/** How many requests ended in which way. Unexpected errors are reported separately. */
record OutcomeCounts(int completed, int replayed, int declined, int rejected, int blocked, int rolledBack) {

    /** Outcomes that are not mentioned did not happen. */
    static OutcomeCounts of(Map<Outcome, Integer> counts) {
        return new OutcomeCounts(
                counts.getOrDefault(Outcome.COMPLETED, 0),
                counts.getOrDefault(Outcome.REPLAYED, 0),
                counts.getOrDefault(Outcome.DECLINED, 0),
                counts.getOrDefault(Outcome.REJECTED, 0),
                counts.getOrDefault(Outcome.BLOCKED, 0),
                counts.getOrDefault(Outcome.ROLLED_BACK, 0));
    }
}
