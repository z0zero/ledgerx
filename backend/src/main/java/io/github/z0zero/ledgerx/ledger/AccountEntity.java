package io.github.z0zero.ledgerx.ledger;

import io.github.z0zero.ledgerx.shared.AssignedIdEntity;
import io.github.z0zero.ledgerx.shared.money.Money;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * Only {@link AccountRepository#lockAll} may load this entity. An instance that was read without a lock could stay in the
 * persistence context and hide a newer balance from the posting engine. Everything that only reads uses projections.
 */
@Entity
@Table(name = "ledger_account")
class AccountEntity extends AssignedIdEntity {

    static final String CURRENCY = "IDR";

    @Column(updatable = false)
    private UUID workspaceId;

    @Enumerated(EnumType.STRING)
    @Column(updatable = false)
    private AccountKind kind;

    @Column(updatable = false)
    private String name;

    @Column(updatable = false)
    private String origin;

    @Column(updatable = false)
    private String currency;

    private Money balance;

    @Column(updatable = false)
    private Instant createdAt;

    protected AccountEntity() {}

    AccountEntity(UUID id, UUID workspaceId, AccountKind kind, String name, String origin, Instant createdAt) {
        super(id);
        this.workspaceId = workspaceId;
        this.kind = kind;
        this.name = name;
        this.origin = origin;
        this.currency = CURRENCY;
        this.balance = Money.ZERO;
        this.createdAt = createdAt;
    }

    /** Wallets cannot be overdrawn. The funding source stands for the outside world and is never exhausted. */
    boolean covers(Money amount) {
        return kind == AccountKind.FUNDING_SOURCE || !balance.isLessThan(amount);
    }

    boolean canHold(Money amount) {
        return balance.canAdd(amount);
    }

    void apply(Direction direction, Money amount) {
        balance = kind.increasesWith(direction) ? balance.plus(amount) : balance.minus(amount);
    }

    Money balance() {
        return balance;
    }

    String origin() {
        return origin;
    }

    AccountRef toRef() {
        return new AccountRef(getId(), name, kind);
    }
}
