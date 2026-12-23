package io.github.z0zero.ledgerx.payment;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Identifies what a request asks for, so a reused key with a different payload can be told apart from a retry.
 *
 * <p>Fields are separated by line breaks. Only the note may contain one itself, and it comes last, so two different requests
 * never produce the same text.
 */
record RequestFingerprint(String value) {

    static RequestFingerprint ofTopUp(UUID walletId, long amount) {
        return hash("TOP_UP\n" + walletId + "\n" + amount);
    }

    static RequestFingerprint ofTransfer(UUID sourceId, UUID destinationId, long amount, String note) {
        return hash("TRANSFER\n" + sourceId + "\n" + destinationId + "\n" + amount + (note == null ? "" : "\n" + note));
    }

    private static RequestFingerprint hash(String canonicalRequest) {
        try {
            byte[] digest =
                    MessageDigest.getInstance("SHA-256").digest(canonicalRequest.getBytes(StandardCharsets.UTF_8));
            return new RequestFingerprint(HexFormat.of().formatHex(digest));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("Every Java platform provides SHA-256", exception);
        }
    }
}
