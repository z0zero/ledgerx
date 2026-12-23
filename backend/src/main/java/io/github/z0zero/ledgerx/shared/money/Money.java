package io.github.z0zero.ledgerx.shared.money;

import java.util.Locale;

/**
 * A non-negative amount of whole rupiah, the smallest unit the ledger knows. Arithmetic is exact: results outside the
 * supported range are rejected, never wrapped or rounded.
 */
public record Money(long amount) implements Comparable<Money> {

    /** Largest integer that every JSON consumer can represent exactly (2^53 - 1). */
    public static final long MAX_AMOUNT = 9_007_199_254_740_991L;

    public static final Money ZERO = new Money(0);

    public Money {
        if (amount < 0 || amount > MAX_AMOUNT) {
            throw new IllegalArgumentException("Amount out of range: " + amount);
        }
    }

    public static Money of(long amount) {
        return new Money(amount);
    }

    public Money plus(Money other) {
        return new Money(Math.addExact(amount, other.amount));
    }

    public Money minus(Money other) {
        return new Money(Math.subtractExact(amount, other.amount));
    }

    public boolean isLessThan(Money other) {
        return amount < other.amount;
    }

    /** Whether adding {@code other} stays within the supported range. */
    public boolean canAdd(Money other) {
        return other.amount <= MAX_AMOUNT - amount;
    }

    /** Indonesian notation regardless of the server locale, for example {@code Rp100.000}. */
    public String format() {
        return "Rp" + String.format(Locale.ROOT, "%,d", amount).replace(',', '.');
    }

    @Override
    public int compareTo(Money other) {
        return Long.compare(amount, other.amount);
    }

    @Override
    public String toString() {
        return format();
    }
}
