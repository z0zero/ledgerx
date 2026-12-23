package io.github.z0zero.ledgerx.workspace;

import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.time.Clock;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Owns the isolation boundary. A user works in exactly one active workspace, and every query in the other modules is
 * restricted to the workspace returned here, so data of other users is unreachable by construction.
 */
@Service
@Transactional
public class WorkspaceService {

    private final WorkspaceRepository workspaces;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    WorkspaceService(WorkspaceRepository workspaces, ApplicationEventPublisher events, Clock clock) {
        this.workspaces = workspaces;
        this.events = events;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public UUID requireActive(UUID userId) {
        return workspaces.findActiveId(userId).orElseThrow(WorkspaceService::noActiveWorkspace);
    }

    /**
     * Like {@link #requireActive}, but holds the workspace until the transaction ends. Serializes structural changes, such as
     * counting wallets before adding one. Money movements do not need this lock.
     */
    public UUID lockActive(UUID userId) {
        return lock(userId).getId();
    }

    public UUID open(UUID ownerId) {
        UUID workspaceId =
                workspaces.saveAndFlush(new Workspace(ownerId, clock.instant())).getId();
        events.publishEvent(new WorkspaceOpened(workspaceId));
        return workspaceId;
    }

    /** Archives the current workspace and opens an empty one. Ledger records stay untouched in the archived workspace. */
    public UUID replace(UUID ownerId) {
        lock(ownerId).archive(clock.instant());
        workspaces.flush();
        return open(ownerId);
    }

    /**
     * If the workspace is replaced while this transaction waits for it, PostgreSQL finds no active one, because the statement
     * began before the new one existed. The next statement sees it.
     */
    private Workspace lock(UUID ownerId) {
        Optional<Workspace> locked;
        do {
            requireActive(ownerId);
            locked = workspaces.lockActive(ownerId);
        } while (locked.isEmpty());
        return locked.get();
    }

    private static ApiException noActiveWorkspace() {
        return new ApiException(ErrorCode.UNAUTHENTICATED, "This session is no longer valid.");
    }
}
