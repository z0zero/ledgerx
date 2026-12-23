package io.github.z0zero.ledgerx.sandbox.simulation;

enum RunStatus {
    RUNNING,

    /** Everything that was checked is as it has to be. */
    PASSED,

    /** LedgerX did something that it must not do. */
    FAILED,

    /** The run never ended, because the process that worked on it stopped. Derived when reading, never stored. */
    INTERRUPTED
}
