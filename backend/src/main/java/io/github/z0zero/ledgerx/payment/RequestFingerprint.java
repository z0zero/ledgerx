package io.github.z0zero.ledgerx.payment;

import io.github.z0zero.ledgerx.shared.Sha256;
import java.util.UUID;

/**
 * Identifies what a request asks for, so a reused key with a different payload can be told apart from a retry.
 *
 * <p>Fields are separated by line breaks, which none of them can contain, so two different requests never produce the same
 * text.
 */
record RequestFingerprint(String value) {

    static RequestFingerprint ofTopUp(UUID walletId, long amount) {
        return hash("TOP_UP\n" + walletId + "\n" + amount);
    }

    static RequestFingerprint ofTransfer(UUID sourceId, UUID destinationId, long amount, String note) {
        return hash("TRANSFER\n" + sourceId + "\n" + destinationId + "\n" + amount + (note == null ? "" : "\n" + note));
    }

    private static RequestFingerprint hash(String canonicalRequest) {
        return new RequestFingerprint(Sha256.of(canonicalRequest));
    }
}
