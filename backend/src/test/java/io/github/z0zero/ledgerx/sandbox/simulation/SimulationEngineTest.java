package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.github.z0zero.ledgerx.identity.AccessTokens;
import io.github.z0zero.ledgerx.sandbox.SandboxPermits;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.time.Clock;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/** Runs against a port on which nobody listens, like a server that has begun to shut down. */
class SimulationEngineTest {

    private static final SimulationPlan PLAN = Samples.plan(ScenarioId.CONCURRENT_TRANSFERS);

    private final RunSetup setup = mock();
    private final AccessTokens accessTokens = mock();
    private final RunObserver observer = mock();
    private final SimulationRuns runs = mock();
    private final MockEnvironment environment = new MockEnvironment();
    private final SimulationEngine engine = new SimulationEngine(
            new SandboxPermits(),
            new ActiveRuns(),
            setup,
            accessTokens,
            mock(),
            observer,
            runs,
            environment,
            Samples.JSON,
            Clock.systemUTC());

    @BeforeEach
    void prepareRun() throws IOException {
        when(setup.start(any(), any(), any(), any())).thenReturn(Samples.started(PLAN));
        when(accessTokens.issue(any(), any(), any())).thenReturn("token");
        when(observer.observe(any(), any()))
                .thenReturn(new LedgerObservation(new FinalBalances(100_000, 0), List.of(), 0, true));
        environment.setProperty("local.server.port", String.valueOf(unusedPort()));
    }

    @Test
    void aServerThatDoesNotAnswerFailsTheRun() {
        assertThat(engine.run(UUID.randomUUID(), PLAN, "req_1").status()).isEqualTo(RunStatus.FAILED);
    }

    /** Whoever restarts LedgerX has not found a mistake in it. */
    @Test
    void aShutdownBreaksTheRunOff() {
        engine.shutDown();

        ApiException broken =
                catchThrowableOfType(ApiException.class, () -> engine.run(UUID.randomUUID(), PLAN, "req_1"));

        assertThat(broken.code()).isEqualTo(ErrorCode.INTERNAL_ERROR);
        verify(runs, never()).complete(any());
    }

    private static int unusedPort() throws IOException {
        try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            return socket.getLocalPort();
        }
    }
}
