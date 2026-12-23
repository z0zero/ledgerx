package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.shared.AssignedIdEntity;
import io.github.z0zero.ledgerx.shared.money.Money;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.Immutable;

@Entity
@Immutable
@Table(name = "ledger_transaction")
class TransactionEntity extends AssignedIdEntity {

    private UUID workspaceId;

    @Enumerated(EnumType.STRING)
    private TransactionType type;

    @Enumerated(EnumType.STRING)
    private TransactionStatus status;

    @Enumerated(EnumType.STRING)
    private DeclineReason declineReason;

    private Money amount;

    private String currency;

    private UUID debitAccountId;

    private UUID creditAccountId;

    private Money availableBalance;

    private String note;

    private UUID correlationId;

    private UUID initiatedBy;

    private String requestId;

    private Instant createdAt;

    protected TransactionEntity() {}

    private TransactionEntity(
            PostingCommand command,
            TransactionStatus status,
            DeclineReason declineReason,
            Money availableBalance,
            Instant createdAt) {
        super(command.transactionId());
        this.workspaceId = command.workspaceId();
        this.type = command.type();
        this.status = status;
        this.declineReason = declineReason;
        this.amount = command.amount();
        this.currency = AccountEntity.CURRENCY;
        this.debitAccountId = command.debitAccountId();
        this.creditAccountId = command.creditAccountId();
        this.availableBalance = availableBalance;
        this.note = command.note();
        this.correlationId = command.correlationId();
        this.initiatedBy = command.initiatedBy();
        this.requestId = command.requestId();
        this.createdAt = createdAt;
    }

    static TransactionEntity posted(PostingCommand command, Instant createdAt) {
        return new TransactionEntity(command, TransactionStatus.POSTED, null, null, createdAt);
    }

    static TransactionEntity declined(PostingCommand command, Money availableBalance, Instant createdAt) {
        return new TransactionEntity(
                command, TransactionStatus.DECLINED, DeclineReason.INSUFFICIENT_FUNDS, availableBalance, createdAt);
    }

    TransactionStatus status() {
        return status;
    }

    DeclineReason declineReason() {
        return declineReason;
    }

    Money availableBalance() {
        return availableBalance;
    }

    Instant createdAt() {
        return createdAt;
    }
}
