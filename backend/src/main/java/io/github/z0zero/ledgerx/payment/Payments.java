package io.github.z0zero.ledgerx.payment;

import io.github.z0zero.ledgerx.ledger.Accounts;
import io.github.z0zero.ledgerx.ledger.LedgerQueries;
import io.github.z0zero.ledgerx.ledger.PostingCommand;
import io.github.z0zero.ledgerx.ledger.PostingEngine;
import io.github.z0zero.ledgerx.ledger.TransactionType;
import io.github.z0zero.ledgerx.payment.IdempotencyClaims.Claim;
import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.wallet.Wallets;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Moves money exactly once per idempotency key. The claim and the movement share one database transaction. */
@Service
@Transactional
public class Payments {

    private final WorkspaceService workspaces;
    private final Wallets wallets;
    private final Accounts accounts;
    private final PostingEngine engine;
    private final LedgerQueries ledger;
    private final IdempotencyClaims claims;

    Payments(
            WorkspaceService workspaces,
            Wallets wallets,
            Accounts accounts,
            PostingEngine engine,
            LedgerQueries ledger,
            IdempotencyClaims claims) {
        this.workspaces = workspaces;
        this.wallets = wallets;
        this.accounts = accounts;
        this.engine = engine;
        this.ledger = ledger;
        this.claims = claims;
    }

    public PaymentResult topUp(UUID userId, UUID walletId, Money amount, IdempotencyKey key, String requestId) {
        UUID workspaceId = workspaces.requireActive(userId);
        if (wallets.requireSimulationRunOf(workspaceId, walletId).isPresent()) {
            throw simulationWallet();
        }
        UUID fundingSourceId = accounts.fundingSource(workspaceId);

        RequestFingerprint fingerprint = RequestFingerprint.ofTopUp(walletId, amount.amount());
        return once(
                workspaceId,
                key,
                fingerprint,
                transactionId -> new PostingCommand(
                        transactionId,
                        workspaceId,
                        TransactionType.TOP_UP,
                        fundingSourceId,
                        walletId,
                        amount,
                        null,
                        null,
                        userId,
                        requestId));
    }

    PaymentResult transfer(
            UUID userId,
            UUID sourceId,
            UUID destinationId,
            Money amount,
            String note,
            IdempotencyKey key,
            String requestId,
            boolean bySimulation) {
        UUID workspaceId = workspaces.requireActive(userId);
        Optional<UUID> simulationRunId = wallets.requireSimulationRunOf(workspaceId, sourceId);
        // The money of a simulation stays inside its run and only the engine moves it. Otherwise nobody could tell
        // afterwards whether the result shows what the engine did.
        if (simulationRunId.isPresent() != bySimulation
                || !simulationRunId.equals(wallets.requireSimulationRunOf(workspaceId, destinationId))) {
            throw simulationWallet();
        }

        RequestFingerprint fingerprint = RequestFingerprint.ofTransfer(sourceId, destinationId, amount.amount(), note);
        return once(
                workspaceId,
                key,
                fingerprint,
                transactionId -> new PostingCommand(
                        transactionId,
                        workspaceId,
                        TransactionType.TRANSFER,
                        sourceId,
                        destinationId,
                        amount,
                        note,
                        simulationRunId.orElse(null),
                        userId,
                        requestId));
    }

    private static ApiException simulationWallet() {
        return new ApiException(
                ErrorCode.SIMULATION_WALLET, "Wallets of a simulation can only be used by that simulation.");
    }

    private PaymentResult once(
            UUID workspaceId,
            IdempotencyKey key,
            RequestFingerprint fingerprint,
            Function<UUID, PostingCommand> command) {
        UUID transactionId = Ids.next();
        if (claims.claim(workspaceId, key, fingerprint, transactionId)) {
            return new PaymentResult(engine.post(command.apply(transactionId)), false);
        }
        Claim earlier = claims.get(workspaceId, key);
        if (!earlier.fingerprint().equals(fingerprint)) {
            throw new ApiException(
                    ErrorCode.IDEMPOTENCY_KEY_REUSED,
                    "This idempotency key was already used for a different request. Nothing was moved.");
        }
        return new PaymentResult(
                ledger.find(workspaceId, earlier.transactionId()).orElseThrow(), true);
    }
}
