package io.github.z0zero.ledgerx.identity;

import io.github.z0zero.ledgerx.shared.Sha256;
import java.security.SecureRandom;
import java.util.Base64;

/** The secret that proves a session. Only the browser keeps it, the database knows nothing but its hash. */
record SessionToken(String value) {

    private static final int RANDOM_BYTES = 32;
    private static final SecureRandom RANDOM = new SecureRandom();

    static SessionToken generate() {
        byte[] bytes = new byte[RANDOM_BYTES];
        RANDOM.nextBytes(bytes);
        return new SessionToken(Base64.getUrlEncoder().withoutPadding().encodeToString(bytes));
    }

    /** A fast hash without salt is enough here: unlike a password, a random token cannot be guessed. */
    String hash() {
        return Sha256.of(value);
    }
}
