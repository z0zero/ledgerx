package io.github.z0zero.ledgerx.shared;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import io.github.z0zero.ledgerx.shared.money.Money;
import java.util.Locale;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class MoneyTest {

    @ParameterizedTest
    @CsvSource({
        "0, Rp0",
        "999, Rp999",
        "1000, Rp1.000",
        "100000, Rp100.000",
        "9007199254740991, Rp9.007.199.254.740.991"
    })
    void formatsInIndonesianNotation(long amount, String expected) {
        assertThat(Money.of(amount).format()).isEqualTo(expected);
    }

    @Test
    void formattingDoesNotDependOnTheServerLocale() {
        Locale original = Locale.getDefault();
        try {
            Locale.setDefault(Locale.GERMANY);
            assertThat(Money.of(1_234_567).format()).isEqualTo("Rp1.234.567");
            Locale.setDefault(Locale.forLanguageTag("ar-EG"));
            assertThat(Money.of(1_234_567).format()).isEqualTo("Rp1.234.567");
        } finally {
            Locale.setDefault(original);
        }
    }

    @Test
    void addsAndSubtractsExactly() {
        assertThat(Money.of(80_000).plus(Money.of(20_000))).isEqualTo(Money.of(100_000));
        assertThat(Money.of(100_000).minus(Money.of(80_000))).isEqualTo(Money.of(20_000));
        assertThat(Money.of(5).minus(Money.of(5))).isEqualTo(Money.ZERO);
    }

    @ParameterizedTest
    @ValueSource(longs = {-1, Long.MIN_VALUE, Money.MAX_AMOUNT + 1, Long.MAX_VALUE})
    void rejectsAmountsOutsideTheSupportedRange(long amount) {
        assertThatIllegalArgumentException().isThrownBy(() -> Money.of(amount));
    }

    @Test
    void neverGoesBelowZeroOrAboveTheMaximum() {
        assertThatIllegalArgumentException().isThrownBy(() -> Money.of(1).minus(Money.of(2)));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> Money.of(Money.MAX_AMOUNT).plus(Money.of(1)));
    }

    @Test
    void knowsWhetherAnAdditionFits() {
        assertThat(Money.of(Money.MAX_AMOUNT - 1).canAdd(Money.of(1))).isTrue();
        assertThat(Money.of(Money.MAX_AMOUNT).canAdd(Money.of(1))).isFalse();
    }

    @Test
    void comparesByAmount() {
        assertThat(Money.of(1).isLessThan(Money.of(2))).isTrue();
        assertThat(Money.of(2).isLessThan(Money.of(2))).isFalse();
        assertThat(Money.of(3)).isGreaterThan(Money.of(2));
    }
}
