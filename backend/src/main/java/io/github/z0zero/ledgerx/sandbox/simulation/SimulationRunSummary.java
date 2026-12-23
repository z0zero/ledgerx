package io.github.z0zero.ledgerx.sandbox.simulation;

import java.time.Instant;
import java.util.UUID;

/** One line in the history of a workspace. */
record SimulationRunSummary(
        UUID id, int number, ScenarioId scenario, RunStatus status, Instant startedAt, int requestCount) {}
