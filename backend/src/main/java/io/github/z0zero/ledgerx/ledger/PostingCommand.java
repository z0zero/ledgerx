package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.shared.money.Money;
import java.util.UUID;

/**
 * A request to move money between two accounts of one workspace.
 *
 * @param transactionId chosen by the caller, so it can be referenced before the transaction is posted
 * @param correlationId groups transactions of one process, may be null
 */
public record PostingCommand(
        UUID transactionId,
        UUID workspaceId,
        TransactionType type,
        UUID debitAccountId,
        UUID creditAccountId,
        Money amount,
        String note,
        UUID correlationId,
        UUID initiatedBy,
        String requestId) {}
