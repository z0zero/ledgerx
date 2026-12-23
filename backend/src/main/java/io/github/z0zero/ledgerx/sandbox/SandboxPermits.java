package io.github.z0zero.ledgerx.sandbox;

import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.time.Duration;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import org.springframework.stereotype.Component;

/**
 * Decides who may use the sandbox right now. Permits are never waited for: the caller learns immediately that something else
 * is running. They live in memory only, so a crash cannot leave a user locked out.
 */
@Component
@ConditionalOnSandbox
public class SandboxPermits {

    private static final int SIMULATIONS_AT_ONCE = 3;

    private final Set<UUID> busyUsers = ConcurrentHashMap.newKeySet();
    private final Semaphore simulations = new Semaphore(SIMULATIONS_AT_ONCE);

    /** Held for as long as the work runs. */
    public interface Permit extends AutoCloseable {

        @Override
        void close();
    }

    /** For work that must not overlap with a simulation of the same user, such as a reset. */
    Permit forUser(UUID userId) {
        if (!busyUsers.add(userId)) {
            throw new ApiException(
                    ErrorCode.SIMULATION_IN_PROGRESS, "A simulation is still running. Wait for it to finish.");
        }
        return () -> busyUsers.remove(userId);
    }

    /** For a simulation, which also counts towards the capacity shared by all users. */
    public Permit forSimulation(UUID userId) {
        Permit user = forUser(userId);
        if (!simulations.tryAcquire()) {
            user.close();
            throw new ApiException(ErrorCode.SANDBOX_BUSY, "Other simulations are running. Try again in a moment.")
                    .retryAfter(Duration.ofSeconds(2));
        }
        return () -> {
            simulations.release();
            user.close();
        };
    }

    boolean isBusy(UUID userId) {
        return busyUsers.contains(userId);
    }
}
