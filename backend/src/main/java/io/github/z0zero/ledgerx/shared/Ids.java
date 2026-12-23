package io.github.z0zero.ledgerx.shared;

import java.security.SecureRandom;
import java.util.UUID;

/** Generates UUIDv7 identifiers (RFC 9562): unpredictable, but time ordered, which keeps B-tree inserts local. */
public final class Ids {

    private static final SecureRandom RANDOM = new SecureRandom();

    private Ids() {}

    public static UUID next() {
        long timestamp = System.currentTimeMillis() << 16;
        long version = 0x7000L;
        long randomA = RANDOM.nextInt(1 << 12);
        long variant = 0x8000_0000_0000_0000L;
        long randomB = RANDOM.nextLong() & 0x3FFF_FFFF_FFFF_FFFFL;
        return new UUID(timestamp | version | randomA, variant | randomB);
    }
}
