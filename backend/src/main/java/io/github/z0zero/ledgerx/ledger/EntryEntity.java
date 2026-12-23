package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.shared.money.Money;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.Immutable;

@Entity
@Immutable
@Table(name = "ledger_entry")
class EntryEntity {

    /** An identity column, not a pooled sequence: within an account, id order must equal the order of balance changes. */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private UUID workspaceId;

    private UUID transactionId;

    private UUID accountId;

    @Enumerated(EnumType.STRING)
    private Direction direction;

    private Money amount;

    private Money balanceAfter;

    private Instant createdAt;

    protected EntryEntity() {}

    EntryEntity(
            UUID workspaceId,
            UUID transactionId,
            UUID accountId,
            Direction direction,
            Money amount,
            Money balanceAfter,
            Instant createdAt) {
        this.workspaceId = workspaceId;
        this.transactionId = transactionId;
        this.accountId = accountId;
        this.direction = direction;
        this.amount = amount;
        this.balanceAfter = balanceAfter;
        this.createdAt = createdAt;
    }

    Long id() {
        return id;
    }
}
