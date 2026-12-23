package io.github.z0zero.ledgerx.sandbox.simulation;

import io.github.z0zero.ledgerx.identity.Users;
import io.github.z0zero.ledgerx.identity.Users.NewUser;
import io.github.z0zero.ledgerx.ledger.Accounts;
import io.github.z0zero.ledgerx.ledger.PostingCommand;
import io.github.z0zero.ledgerx.ledger.PostingEngine;
import io.github.z0zero.ledgerx.ledger.TransactionType;
import io.github.z0zero.ledgerx.sandbox.simulation.PlannedWallet.Owner;
import io.github.z0zero.ledgerx.sandbox.simulation.SimulationRun.RunWallet;
import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.shared.money.Money;
import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import io.github.z0zero.ledgerx.wallet.Wallets;
import io.github.z0zero.ledgerx.workspace.WorkspaceService;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Records a run and gives it fresh wallets, so no experiment depends on what happened before it. */
@Component
@ConditionalOnSandbox
class RunSetup {

    private final WorkspaceService workspaces;
    private final Users users;
    private final Wallets wallets;
    private final Accounts accounts;
    private final PostingEngine postings;
    private final SimulationRuns runs;
    private final RunObserver observer;
    private final Clock clock;

    RunSetup(
            WorkspaceService workspaces,
            Users users,
            Wallets wallets,
            Accounts accounts,
            PostingEngine postings,
            SimulationRuns runs,
            RunObserver observer,
            Clock clock) {
        this.workspaces = workspaces;
        this.users = users;
        this.wallets = wallets;
        this.accounts = accounts;
        this.postings = postings;
        this.runs = runs;
        this.observer = observer;
        this.clock = clock;
    }

    /** A person who holds a wallet of the run. */
    private record Holder(UUID userId, UUID workspaceId) {}

    @Transactional
    StartedRun start(UUID runId, UUID userId, SimulationPlan plan, String requestId) {
        Holder you = new Holder(userId, workspaces.lockActive(userId));
        Instant startedAt = clock.instant();
        int number = runs.insert(runId, you.workspaceId(), plan, startedAt);

        Holder sourceHolder = plan.source().owner() == Owner.YOU ? you : somebodyElse();
        String origin = "Run " + number + " · " + plan.scenario().title();
        return new StartedRun(
                runId,
                number,
                plan,
                startedAt,
                open(plan.source(), sourceHolder, runId, origin, requestId),
                open(plan.destination(), you, runId, origin, requestId),
                sourceHolder.userId(),
                Stream.of(you.workspaceId(), sourceHolder.workspaceId())
                        .distinct()
                        .toList());
    }

    private Holder somebodyElse() {
        NewUser user = users.createSimulatedUser("Simulated user");
        return new Holder(user.userId(), user.workspaceId());
    }

    private RunWallet open(PlannedWallet planned, Holder holder, UUID runId, String origin, String requestId) {
        UUID walletId = (planned.owner() == Owner.YOU
                        ? wallets.openForSimulation(holder.workspaceId(), planned.name(), runId, origin)
                        // A run can only refer to wallets of its own workspace, so this is an ordinary wallet of the
                        // other user.
                        : wallets.open(holder.workspaceId(), planned.name()))
                .id();
        if (planned.balance() > 0) {
            postings.post(new PostingCommand(
                    Ids.next(),
                    holder.workspaceId(),
                    TransactionType.TOP_UP,
                    accounts.fundingSource(holder.workspaceId()),
                    walletId,
                    Money.of(planned.balance()),
                    null,
                    runId,
                    holder.userId(),
                    requestId));
        }
        return RunWallet.of(planned, walletId, observer.balanceOf(walletId));
    }
}
