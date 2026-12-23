package io.github.z0zero.ledgerx.sandbox;

import io.github.z0zero.ledgerx.payment.IdempotencyKey;
import io.github.z0zero.ledgerx.payment.Payments;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.wallet.Wallets;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** The wallets everybody finds in a fresh sandbox. They are funded like any other wallet, so their books are complete. */
@Component
@ConditionalOnSandbox
class SandboxFixture {

    private static final Money STARTING_BALANCE = Money.of(100_000);

    private final Wallets wallets;
    private final Payments payments;

    SandboxFixture(Wallets wallets, Payments payments) {
        this.wallets = wallets;
        this.payments = payments;
    }

    /**
     * Fills a workspace inside the transaction that opened it, so nobody ever sees it half prepared.
     *
     * @param requestId the request that asked for the sandbox, recorded in the ledger
     */
    @Transactional(propagation = Propagation.MANDATORY)
    void prepare(UUID userId, UUID workspaceId, String requestId) {
        UUID funded = wallets.open(workspaceId, "Wallet A").id();
        wallets.open(workspaceId, "Wallet B");
        payments.topUp(userId, funded, STARTING_BALANCE, IdempotencyKey.parse("sandbox-funding-" + funded), requestId);
    }
}
