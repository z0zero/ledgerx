package io.github.z0zero.ledgerx.sandbox;

import io.github.z0zero.ledgerx.sandbox.SandboxPermits.Permit;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.wallet.WalletList;
import io.github.z0zero.ledgerx.wallet.Wallets;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Starts over with a fresh workspace. The old one is archived together with its ledger, which is never deleted. */
@Service
@ConditionalOnSandbox
class SandboxReset {

    private final SandboxPermits permits;
    private final WorkspaceService workspaces;
    private final SandboxFixture fixture;
    private final Wallets wallets;
    private final TransactionTemplate transaction;

    SandboxReset(
            SandboxPermits permits,
            WorkspaceService workspaces,
            SandboxFixture fixture,
            Wallets wallets,
            TransactionTemplate transaction) {
        this.permits = permits;
        this.workspaces = workspaces;
        this.fixture = fixture;
        this.wallets = wallets;
        this.transaction = transaction;
    }

    /**
     * The permit outlives the transaction. A simulation that started any earlier would still find the old workspace, which is
     * about to be archived under its feet.
     */
    WalletList reset(UUID userId, String requestId) {
        try (Permit ignored = permits.forUser(userId)) {
            return transaction.execute(status -> {
                // Turns away an access token that outlived its user. Nobody else is without a workspace.
                workspaces.requireActive(userId);
                fixture.prepare(userId, workspaces.replace(userId), requestId);
                return wallets.list(userId);
            });
        }
    }
}
