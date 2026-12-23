package io.github.z0zero.ledgerx.wallet;

import io.github.z0zero.ledgerx.ledger.Accounts;
import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.wallet.WalletEntity.Purpose;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class Wallets {

    static final int MAX_WALLETS = 20;

    private static final String CURRENCY = "IDR";

    private final WalletRepository wallets;
    private final Accounts accounts;
    private final WorkspaceService workspaces;
    private final Clock clock;

    Wallets(WalletRepository wallets, Accounts accounts, WorkspaceService workspaces, Clock clock) {
        this.wallets = wallets;
        this.accounts = accounts;
        this.workspaces = workspaces;
        this.clock = clock;
    }

    /** The lock on the workspace makes both checks reliable under concurrent requests. */
    public Wallet create(UUID userId, String name) {
        UUID workspaceId = workspaces.lockActive(userId);
        if (wallets.existsByWorkspaceIdAndPurposeAndNameIgnoreCase(workspaceId, Purpose.STANDARD, name)) {
            throw new ApiException(ErrorCode.WALLET_NAME_TAKEN, "You already have a wallet named " + name + ".");
        }
        if (wallets.countByWorkspaceIdAndPurpose(workspaceId, Purpose.STANDARD) >= MAX_WALLETS) {
            throw new ApiException(
                    ErrorCode.WALLET_LIMIT_REACHED, "A workspace can hold up to " + MAX_WALLETS + " wallets.");
        }
        return open(workspaceId, name);
    }

    /** Opens a wallet in a workspace that nobody else uses yet. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Wallet open(UUID workspaceId, String name) {
        return open(workspaceId, name, null, null);
    }

    /** Opens a wallet that belongs to a simulation run and does not appear among the wallets of the user. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Wallet openForSimulation(UUID workspaceId, String name, UUID simulationRunId, String origin) {
        return open(workspaceId, name, simulationRunId, origin);
    }

    private Wallet open(UUID workspaceId, String name, UUID simulationRunId, String origin) {
        UUID accountId = accounts.openWallet(workspaceId, name, origin);
        WalletEntity wallet =
                wallets.saveAndFlush(new WalletEntity(accountId, workspaceId, name, simulationRunId, clock.instant()));
        return toWallet(wallet, 0);
    }

    @Transactional(readOnly = true)
    public WalletList list(UUID userId) {
        UUID workspaceId = workspaces.requireActive(userId);
        List<WalletEntity> found =
                wallets.findByWorkspaceIdAndPurposeOrderByCreatedAtAscIdAsc(workspaceId, Purpose.STANDARD);
        Map<UUID, Long> balances = accounts.balances(
                workspaceId, found.stream().map(WalletEntity::getId).toList());
        List<Wallet> result = found.stream()
                .map(wallet -> toWallet(wallet, balances.get(wallet.getId())))
                .toList();
        return new WalletList(result, result.stream().mapToLong(Wallet::balance).sum());
    }

    @Transactional(readOnly = true)
    public Wallet get(UUID userId, UUID walletId) {
        UUID workspaceId = workspaces.requireActive(userId);
        WalletEntity wallet = require(workspaceId, walletId);
        return toWallet(
                wallet, accounts.balances(workspaceId, List.of(walletId)).get(walletId));
    }

    /**
     * Checks that the wallet belongs to the workspace. Wallets of other users get the same answer as wallets that do not exist.
     *
     * @return the simulation run the wallet belongs to, or empty for a wallet of the user
     */
    @Transactional(readOnly = true)
    public Optional<UUID> requireSimulationRunOf(UUID workspaceId, UUID walletId) {
        return Optional.ofNullable(require(workspaceId, walletId).simulationRunId());
    }

    private WalletEntity require(UUID workspaceId, UUID walletId) {
        return wallets.findByWorkspaceIdAndId(workspaceId, walletId).orElseThrow(Wallets::notFound);
    }

    public static ApiException notFound() {
        return new ApiException(ErrorCode.WALLET_NOT_FOUND, "This wallet does not exist in your workspace.");
    }

    private static Wallet toWallet(WalletEntity wallet, long balance) {
        return new Wallet(wallet.getId(), wallet.name(), balance, CURRENCY, wallet.createdAt());
    }
}
