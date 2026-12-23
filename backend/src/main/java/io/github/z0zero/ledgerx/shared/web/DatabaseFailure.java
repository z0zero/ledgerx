package io.github.z0zero.ledgerx.shared.web;

import java.sql.SQLException;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.transaction.CannotCreateTransactionException;

/** Failures of the database that are not the fault of the request, so it can be sent again. */
enum DatabaseFailure {
    NO_CONNECTION("The database is not available right now. Nothing was changed. Send the request again."),
    CONTENTION("Too many requests are waiting for the same data. Nothing was changed. Send the request again."),
    /** If this happens while a commit is on its way, only the database knows whether it was successful. */
    CONNECTION_LOST("The connection to the database was lost before the result was certain. Send the request again. "
            + "A payment with the same idempotency key is never carried out twice.");

    private static final Set<String> CONTENTION_STATES = Set.of(
            "55P03", // lock_not_available, raised by lock_timeout
            "57014", // query_canceled, raised by statement_timeout
            "40P01", // deadlock_detected
            "40001"); // serialization_failure

    private static final Set<String> CONNECTION_STATES = Set.of(
            "57P01", // admin_shutdown
            "57P02", // crash_shutdown
            "57P03", // cannot_connect_now
            "25P03"); // idle_in_transaction_session_timeout

    private static final String CONNECTION_EXCEPTIONS = "08";

    private final String detail;

    DatabaseFailure(String detail) {
        this.detail = detail;
    }

    String detail() {
        return detail;
    }

    /**
     * Looks at the SQLState, because Spring translates the same condition to different exceptions depending on whether JPA or
     * JDBC ran the statement.
     */
    static Optional<DatabaseFailure> behind(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof CannotCreateTransactionException
                    || cause instanceof CannotGetJdbcConnectionException) {
                return Optional.of(NO_CONNECTION);
            }
            if (cause instanceof SQLException sql) {
                String state = sql.getSQLState();
                // Only the connection pool gives no state. It refuses to work with a connection that turned out to be
                // broken.
                if (state == null || CONNECTION_STATES.contains(state) || state.startsWith(CONNECTION_EXCEPTIONS)) {
                    return Optional.of(CONNECTION_LOST);
                }
                if (CONTENTION_STATES.contains(state)) {
                    return Optional.of(CONTENTION);
                }
            }
        }
        return Optional.empty();
    }
}
