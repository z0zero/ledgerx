package io.github.z0zero.ledgerx.sandbox.simulation;

import java.util.List;

/** Requests that are sent at the same moment. The next phase starts when all of them have ended. */
record Phase(List<PlannedRequest> requests) {

    boolean isConcurrent() {
        return requests.size() > 1;
    }
}
