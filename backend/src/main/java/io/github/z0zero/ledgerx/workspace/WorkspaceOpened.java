package io.github.z0zero.ledgerx.workspace;

import java.util.UUID;

/** Published inside the transaction that creates a workspace, so other modules can prepare it before anyone sees it. */
public record WorkspaceOpened(UUID workspaceId) {}
