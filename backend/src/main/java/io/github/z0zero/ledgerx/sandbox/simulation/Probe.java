package io.github.z0zero.ledgerx.sandbox.simulation;

/**
 * An attempt to reach the wallet of another user, with the only answer that is acceptable. Status and code are repeated here on
 * purpose: read from the code under test, the expectation would change together with a mistake.
 */
enum Probe {
    FOREIGN_WALLET(404, "WALLET_NOT_FOUND"),
    NO_TOKEN(401, "UNAUTHENTICATED"),
    FORGED_TOKEN(401, "UNAUTHENTICATED");

    private final int status;
    private final String code;

    Probe(int status, String code) {
        this.status = status;
        this.code = code;
    }

    int status() {
        return status;
    }

    String code() {
        return code;
    }
}
