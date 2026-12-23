package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.ledger.PostingCheckpoints.Stage;
import java.util.List;
import java.util.Objects;
import org.jspecify.annotations.Nullable;

/** Decides what an answer means. Whatever is not exactly one of the known, correct answers is an error. */
final class OutcomeClassifier {

    private OutcomeClassifier() {}

    /** @param run all requests of the run, because a replay can only be judged together with the original */
    static Outcome classify(Exchange exchange, List<Exchange> run) {
        Answer answer = exchange.answer();
        if (answer == null) {
            return Outcome.ERROR;
        }
        PlannedRequest planned = exchange.planned();
        if (planned.probe() != null
                && answer.is(planned.probe().status(), planned.probe().code())) {
            return Outcome.BLOCKED;
        }
        if (answer.replayed()) {
            return run.stream().anyMatch(other -> isOriginalOf(exchange, other)) ? Outcome.REPLAYED : Outcome.ERROR;
        }
        if (answer.status() == 201) {
            return Outcome.COMPLETED;
        }
        if (answer.is(422, "INSUFFICIENT_FUNDS")) {
            return Outcome.DECLINED;
        }
        if (answer.is(422, "IDEMPOTENCY_KEY_REUSED")) {
            return Outcome.REJECTED;
        }
        if (answer.is(500, "INJECTED_FAULT") && provesPartialWork(planned.fault(), answer)) {
            return Outcome.ROLLED_BACK;
        }
        return Outcome.ERROR;
    }

    /** A replay repeats the status and every character of the original answer, which has to be about a transaction. */
    private static boolean isOriginalOf(Exchange replay, Exchange other) {
        return other.answer() != null
                && !other.answer().replayed()
                && other.answer().transactionId() != null
                && Objects.equals(other.planned().keyNumber(), replay.planned().keyNumber())
                && other.answer().status() == replay.answer().status()
                && Objects.equals(
                        other.answer().response().body(),
                        replay.answer().response().body());
    }

    /** A crash before anything was written would show nothing about atomicity. */
    private static boolean provesPartialWork(@Nullable Stage fault, Answer answer) {
        if (fault == null || answer.entriesWritten() == null) {
            return false;
        }
        return answer.entriesWritten()
                == switch (fault) {
                    case AFTER_DEBIT -> 1;
                    case BEFORE_COMMIT -> 2;
                };
    }
}
