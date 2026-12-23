package io.github.z0zero.ledgerx.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

import io.github.z0zero.ledgerx.sandbox.SandboxPermits.Permit;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SandboxPermitsTest {

    private final SandboxPermits permits = new SandboxPermits();
    private final UUID user = UUID.randomUUID();

    @Test
    void aUserRunsOneThingAtATime() {
        try (Permit running = permits.forSimulation(user)) {
            assertThat(permits.isBusy(user)).isTrue();
            assertRefused(ErrorCode.SIMULATION_IN_PROGRESS, () -> permits.forSimulation(user));
            assertRefused(ErrorCode.SIMULATION_IN_PROGRESS, () -> permits.forUser(user));
        }

        assertThat(permits.isBusy(user)).isFalse();
        assertThatCode(() -> permits.forUser(user).close()).doesNotThrowAnyException();
    }

    @Test
    void threeSimulationsRunAtOnce() {
        Permit first = permits.forSimulation(UUID.randomUUID());
        permits.forSimulation(UUID.randomUUID());
        permits.forSimulation(UUID.randomUUID());

        assertRefused(ErrorCode.SANDBOX_BUSY, () -> permits.forSimulation(user));
        assertThat(permits.isBusy(user))
                .as("a refused simulation does not block the user")
                .isFalse();

        first.close();
        assertThatCode(() -> permits.forSimulation(user)).doesNotThrowAnyException();
    }

    private static void assertRefused(ErrorCode expected, Runnable action) {
        assertThatExceptionOfType(ApiException.class)
                .isThrownBy(action::run)
                .extracting(ApiException::code)
                .isEqualTo(expected);
    }
}
