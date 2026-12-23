package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * The runs that this process is working on. A run that is stored as running but is not one of them was cut off, for example by
 * a crash, and will never end.
 */
@Component
@ConditionalOnSandbox
class ActiveRuns {

    private final Set<UUID> ids = ConcurrentHashMap.newKeySet();

    /** Lasts until the result is stored or the engine gave up. */
    interface Registration extends AutoCloseable {

        @Override
        void close();
    }

    /** Has to happen before the run is stored, otherwise it would look like a run that was cut off. */
    Registration register(UUID runId) {
        ids.add(runId);
        return () -> ids.remove(runId);
    }

    Set<UUID> snapshot() {
        return Set.copyOf(ids);
    }

    boolean contains(UUID runId) {
        return ids.contains(runId);
    }
}
