package io.github.z0zero.ledgerx.shared.web;

import java.sql.SQLException;
import java.util.Set;
import org.springframework.transaction.CannotCreateTransactionException;

/** Recognizes failures after which nothing was committed and the same request can simply be sent again. */
final class DatabaseContention {

    /**
     * PostgreSQL conditions that abort a transaction because of other transactions. Checked by SQLState, because Spring
     * translates the same condition to different exceptions depending on whether JPA or JDBC ran the statement.
     */
    private static final Set<String> SQL_STATES = Set.of(
            "55P03", // lock_not_available, raised by lock_timeout
            "57014", // query_canceled, raised by statement_timeout
            "40P01", // deadlock_detected
            "40001"); // serialization_failure

    private DatabaseContention() {}

    static boolean isCauseOf(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof CannotCreateTransactionException) {
                return true;
            }
            if (cause instanceof SQLException sql
                    && sql.getSQLState() != null
                    && SQL_STATES.contains(sql.getSQLState())) {
                return true;
            }
        }
        return false;
    }
}
