package io.github.z0zero.ledgerx.payment;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

class RequestFingerprintTest {

    private static final UUID WALLET_A = UUID.fromString("00000000-0000-7000-8000-00000000000a");
    private static final UUID WALLET_B = UUID.fromString("00000000-0000-7000-8000-00000000000b");

    @Test
    void isTheSameForTheSameRequest() {
        assertThat(RequestFingerprint.ofTransfer(WALLET_A, WALLET_B, 10_000, "Lunch"))
                .isEqualTo(RequestFingerprint.ofTransfer(WALLET_A, WALLET_B, 10_000, "Lunch"));
    }

    @Test
    void differsWhenAnyPartOfTheRequestDiffers() {
        assertThat(Stream.of(
                        RequestFingerprint.ofTransfer(WALLET_A, WALLET_B, 10_000, null),
                        RequestFingerprint.ofTransfer(WALLET_B, WALLET_A, 10_000, null),
                        RequestFingerprint.ofTransfer(WALLET_A, WALLET_B, 10_001, null),
                        RequestFingerprint.ofTransfer(WALLET_A, WALLET_B, 10_000, "Lunch"),
                        RequestFingerprint.ofTopUp(WALLET_A, 10_000),
                        RequestFingerprint.ofTopUp(WALLET_B, 10_000)))
                .doesNotHaveDuplicates();
    }

    @Test
    void cannotBeForgedByMovingDigitsBetweenAmountAndNote() {
        assertThat(RequestFingerprint.ofTransfer(WALLET_A, WALLET_B, 1, "0"))
                .isNotEqualTo(RequestFingerprint.ofTransfer(WALLET_A, WALLET_B, 10, null));
    }
}
