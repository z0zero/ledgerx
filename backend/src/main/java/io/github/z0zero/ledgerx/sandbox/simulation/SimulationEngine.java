package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.identity.AccessTokens;
import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.sandbox.SandboxPermits;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.Drift;
import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/**
 * Runs experiments with LedgerX itself. The engine is a client like any other: it sends real requests over HTTP, waits for the
 * answers and then looks into the database to find out what happened. It has no influence on the outcome.
 *
 * <p>Deliberately without a transaction. A database connection held here could be the one that the requests are waiting for.
 */
@Service
@ConditionalOnSandbox
class SimulationEngine {

    private static final Logger log = LoggerFactory.getLogger(SimulationEngine.class);

    /** Longer than the slowest plan can take if every single request runs into its timeout. */
    private static final Duration TOKEN_LIFETIME = Duration.ofMinutes(2);

    private final SandboxPermits permits;
    private final ActiveRuns activeRuns;
    private final RunSetup setup;
    private final AccessTokens accessTokens;
    private final DriftProbe driftProbe;
    private final RunObserver observer;
    private final SimulationRuns runs;
    private final Environment environment;
    private final JsonMapper json;
    private final Clock clock;
    private volatile boolean isShuttingDown;

    SimulationEngine(
            SandboxPermits permits,
            ActiveRuns activeRuns,
            RunSetup setup,
            AccessTokens accessTokens,
            DriftProbe driftProbe,
            RunObserver observer,
            SimulationRuns runs,
            Environment environment,
            JsonMapper json,
            Clock clock) {
        this.permits = permits;
        this.activeRuns = activeRuns;
        this.setup = setup;
        this.accessTokens = accessTokens;
        this.driftProbe = driftProbe;
        this.observer = observer;
        this.runs = runs;
        this.environment = environment;
        this.json = json;
        this.clock = clock;
    }

    /** Comes before the server stops to accept connections. */
    @EventListener(ContextClosedEvent.class)
    void shutDown() {
        isShuttingDown = true;
    }

    /**
     * Runs the plan and returns the stored result. If the engine itself breaks, the run stays without a result: a verdict about
     * LedgerX would be a guess, so it is reported as interrupted.
     *
     * @param requestId the request that asked for the run
     */
    SimulationRun run(UUID userId, SimulationPlan plan, String requestId) {
        UUID runId = Ids.next();
        try (var permit = permits.forSimulation(userId);
                var registration = activeRuns.register(runId)) {
            StartedRun run = setup.start(runId, userId, plan, requestId);
            try {
                return carryOut(run, userId);
            } catch (RuntimeException exception) {
                log.error("Simulation {} broke off", runId, exception);
                throw new ApiException(
                        ErrorCode.INTERNAL_ERROR,
                        "This run was interrupted before its result could be checked, so it has no verdict. Start a new one.");
            }
        }
    }

    private SimulationRun carryOut(StartedRun run, UUID userId) {
        RequestLog requests = send(run, userId);
        if (isShuttingDown && requests.hasUnanswered()) {
            throw new IllegalStateException("The server was shut down before it answered all requests");
        }
        // First the drift, then the observation: if the falsified balance survived, the final balances would show it.
        Drift drift = injectDrift(run);
        LedgerObservation ledger = observer.observe(run, requests.requestIds());
        SimulationRun result = RunEvaluator.evaluate(run, requests, ledger, drift, clock.instant());
        runs.complete(result);
        return result;
    }

    private RequestLog send(StartedRun run, UUID userId) {
        String accessToken = accessTokens.issue(userId, TOKEN_LIFETIME, Scopes.WALLET, Scopes.SIMULATION);
        RequestFactory requests = new RequestFactory(localServer(), run, accessToken, json);
        try {
            return RequestDispatcher.dispatch(requests.prepareAll(), clock, json);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while a simulation was running", exception);
        }
    }

    /** Read when it is needed, because a server on a random port has none before it is started. */
    private URI localServer() {
        return URI.create("http://127.0.0.1:" + environment.getRequiredProperty("local.server.port"));
    }

    private @Nullable Drift injectDrift(StartedRun run) {
        SimulationConfig config = run.plan().config();
        return config.falsifiesABalance()
                ? driftProbe.inject(run.workspaceIds().getFirst(), run.source(), config.driftAmount())
                : null;
    }
}
