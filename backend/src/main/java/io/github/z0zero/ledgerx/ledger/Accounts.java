package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.shared.Ids;
import io.github.z0zero.ledgerx.workspace.WorkspaceOpened;
import java.time.Clock;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Opens accounts and reads balances. Balances change only through the {@link PostingEngine}. */
@Service
public class Accounts {

    private static final String FUNDING_SOURCE_NAME = "Virtual funding";

    private final AccountRepository accounts;
    private final JdbcClient jdbc;
    private final Clock clock;

    Accounts(AccountRepository accounts, JdbcClient jdbc, Clock clock) {
        this.accounts = accounts;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Every workspace has exactly one funding source, the counterparty of all top-ups. */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void openFundingSource(WorkspaceOpened event) {
        open(event.workspaceId(), AccountKind.FUNDING_SOURCE, FUNDING_SOURCE_NAME, null);
    }

    /** Opens an account with a balance of zero. */
    @Transactional(propagation = Propagation.MANDATORY)
    public UUID openWallet(UUID workspaceId, String name, String origin) {
        return open(workspaceId, AccountKind.WALLET, name, origin);
    }

    private UUID open(UUID workspaceId, AccountKind kind, String name, String origin) {
        return accounts.saveAndFlush(new AccountEntity(Ids.next(), workspaceId, kind, name, origin, clock.instant()))
                .getId();
    }

    @Transactional(readOnly = true)
    public UUID fundingSource(UUID workspaceId) {
        return jdbc.sql("select id from ledger_account where workspace_id = :workspaceId and kind = 'FUNDING_SOURCE'")
                .param("workspaceId", workspaceId)
                .query(UUID.class)
                .single();
    }

    /** Reads all balances in one statement, so they belong to the same moment. */
    @Transactional(readOnly = true)
    public Map<UUID, Long> balances(UUID workspaceId, Collection<UUID> accountIds) {
        Map<UUID, Long> balances = new HashMap<>();
        if (!accountIds.isEmpty()) {
            jdbc.sql("select id, balance from ledger_account where workspace_id = :workspaceId and id in (:ids)")
                    .param("workspaceId", workspaceId)
                    .param("ids", accountIds)
                    .query(row -> {
                        balances.put(row.getObject("id", UUID.class), row.getLong("balance"));
                    });
        }
        return balances;
    }
}
