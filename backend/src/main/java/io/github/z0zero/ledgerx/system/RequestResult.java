package io.github.z0zero.ledgerx.system;

import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import org.jspecify.annotations.Nullable;

/** How a request ended from an operational point of view, which is not always what its HTTP status suggests. */
enum RequestResult {
    SUCCESS,
    CLIENT_ERROR,
    SERVER_ERROR,
    /** A failure that a simulation asked for. It says nothing about the health of the application. */
    INJECTED_FAULT;

    /** @param code the problem the request was answered with, if any */
    static RequestResult of(int status, @Nullable ErrorCode code) {
        if (code == ErrorCode.INJECTED_FAULT) {
            return INJECTED_FAULT;
        }
        // A declined transfer is a decision the ledger made and recorded, not a mistake of the client.
        if (code == ErrorCode.INSUFFICIENT_FUNDS) {
            return SUCCESS;
        }
        if (status >= 500) {
            return SERVER_ERROR;
        }
        return status >= 400 ? CLIENT_ERROR : SUCCESS;
    }
}
