package io.github.z0zero.ledgerx.ledger;

/** One side of a posted transaction, with the effect it had on the account. */
public record LedgerEntry(
        long id, AccountRef account, Direction direction, long amount, long balanceBefore, long balanceAfter) {

    static LedgerEntry of(long id, AccountRef account, Direction direction, long amount, long balanceAfter) {
        long change = account.kind().increasesWith(direction) ? amount : -amount;
        return new LedgerEntry(id, account, direction, amount, balanceAfter - change, balanceAfter);
    }
}
