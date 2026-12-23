package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.ActualOutcome;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.Drift;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/** Turns the observations of a run into its result. It touches nothing, so every kind of misbehaviour can be tried in a test. */
final class RunEvaluator {

    private RunEvaluator() {}

    static SimulationRun evaluate(
            StartedRun run, RequestLog log, LedgerObservation ledger, @Nullable Drift drift, Instant finishedAt) {
        List<SimulatedRequest> requests = log.exchanges().stream()
                .map(exchange -> SimulatedRequest.of(
                        exchange,
                        OutcomeClassifier.classify(exchange, log.exchanges()),
                        ledger.transfersOf(exchange.requestId()),
                        log.releasedAt()))
                .toList();
        Map<Outcome, Integer> outcomes = requests.stream()
                .collect(Collectors.groupingBy(SimulatedRequest::outcome, Collectors.summingInt(request -> 1)));
        ActualOutcome actual = new ActualOutcome(
                OutcomeCounts.of(outcomes),
                outcomes.getOrDefault(Outcome.ERROR, 0),
                Interval.peakOverlap(log.intervals()),
                ledger.balances());
        long fundsBefore = run.source().balanceBefore() + run.destination().balanceBefore();
        int mismatchedAnswers = (int) requests.stream()
                .filter(request -> request.contradictsLedger(
                        run.source().id(), run.destination().id()))
                .count();
        List<Check> checks = RunChecks.evaluate(run.plan(), fundsBefore, actual, mismatchedAnswers, ledger, drift);
        return new SimulationRun(
                run.id(),
                run.number(),
                run.plan().scenario().id(),
                run.plan().config(),
                RunChecks.verdict(checks),
                run.startedAt(),
                finishedAt,
                log.durationMs(),
                List.of(
                        run.source().after(ledger.balances().source()),
                        run.destination().after(ledger.balances().destination())),
                run.plan().expected(),
                actual,
                checks,
                requests,
                drift);
    }
}
