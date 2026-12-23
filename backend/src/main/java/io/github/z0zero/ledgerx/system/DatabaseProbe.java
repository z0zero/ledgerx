package io.github.z0zero.ledgerx.system;

import io.github.z0zero.ledgerx.system.SystemMetrics.DatabaseMetrics;
import io.github.z0zero.ledgerx.system.SystemMetrics.DatabaseStatus;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Asks the database for one answer through the connection pool, just like every payment does. Either of them may be the part
 * that is broken, so the probe gives up after a deadline of its own, which is much shorter than the timeouts of the pool.
 */
@Component
class DatabaseProbe {

    static final Duration DEADLINE = Duration.ofSeconds(2);

    private static final Logger log = LoggerFactory.getLogger(DatabaseProbe.class);
    private static final DatabaseMetrics DOWN = new DatabaseMetrics(DatabaseStatus.DOWN, null, null);

    private final DataSource dataSource;

    DatabaseProbe(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    DatabaseMetrics measure() {
        FutureTask<DatabaseMetrics> roundTrip = new FutureTask<>(this::roundTrip);
        // An interrupt ends the wait for a connection, and in a virtual thread also a blocked read from the network.
        Thread.ofVirtual().name("database-probe").start(roundTrip);
        try {
            return roundTrip.get(DEADLINE.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return DOWN;
        } catch (ExecutionException | TimeoutException exception) {
            log.warn("The database is not available: {}", exception.toString());
            return DOWN;
        } finally {
            roundTrip.cancel(true);
        }
    }

    private DatabaseMetrics roundTrip() throws SQLException {
        try (Connection connection = dataSource.getConnection();
                Statement statement = connection.createStatement()) {
            long startedAt = System.nanoTime();
            try (ResultSet answer = statement.executeQuery("show server_version")) {
                long nanos = System.nanoTime() - startedAt;
                answer.next();
                return new DatabaseMetrics(DatabaseStatus.UP, answer.getString(1), nanos / 1000 / 1000.0);
            }
        }
    }
}
