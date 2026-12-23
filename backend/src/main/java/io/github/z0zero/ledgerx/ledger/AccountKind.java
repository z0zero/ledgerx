package io.github.z0zero.ledgerx.ledger;

public enum AccountKind {

    /** Money the platform owes to a user. A liability, so credits increase it. */
    WALLET(Direction.CREDIT),

    /** Virtual cash that entered the system. An asset, so debits increase it. */
    FUNDING_SOURCE(Direction.DEBIT);

    private final Direction normalSide;

    AccountKind(Direction normalSide) {
        this.normalSide = normalSide;
    }

    public boolean increasesWith(Direction direction) {
        return direction == normalSide;
    }
}
