package io.github.z0zero.ledgerx.sandbox.simulation;

/** One of the two wallets of a run, as it is before the first request. */
record PlannedWallet(Role role, String name, Owner owner, long balance) {

    enum Role {
        SOURCE,
        DESTINATION
    }

    enum Owner {
        YOU,
        ANOTHER_USER
    }
}
