package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.RunWallet;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * A run that is recorded and whose wallets are funded. No request has been sent yet.
 *
 * @param sourceOwnerId the user of the run or, if the source wallet belongs to somebody else, that person
 * @param workspaceIds every workspace that holds a wallet of the run
 */
record StartedRun(
        UUID id,
        int number,
        SimulationPlan plan,
        Instant startedAt,
        RunWallet source,
        RunWallet destination,
        UUID sourceOwnerId,
        List<UUID> workspaceIds) {}
