package io.github.z0zero.ledgerx.system;

import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;
import io.github.z0zero.ledgerx.system.SystemMetrics.ConnectionPoolMetrics;
import io.github.z0zero.ledgerx.system.SystemMetrics.DatabaseMetrics;
import io.github.z0zero.ledgerx.system.SystemMetrics.MemoryMetrics;
import io.github.z0zero.ledgerx.system.SystemMetrics.TransactionTotals;
import io.micrometer.core.instrument.MeterRegistry;
import java.lang.management.ManagementFactory;
import java.lang.management.MemoryUsage;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.stereotype.Component;

/** Collects what is known about the running application at one moment. */
@Component
class SystemMonitor {

    private final TrafficWindow traffic;
    private final DatabaseProbe database;
    private final HikariDataSource dataSource;
    private final MeterRegistry meters;
    private final Clock clock;
    private final String version;

    SystemMonitor(
            TrafficWindow traffic,
            DatabaseProbe database,
            HikariDataSource dataSource,
            MeterRegistry meters,
            Clock clock,
            ObjectProvider<BuildProperties> build) {
        this.traffic = traffic;
        this.database = database;
        this.dataSource = dataSource;
        this.meters = meters;
        this.clock = clock;
        // Maven records the version. An application started from an IDE may not have it.
        this.version =
                build.stream().map(BuildProperties::getVersion).findFirst().orElse("development");
    }

    SystemMetrics measure() {
        // Read first, so the numbers do not include the connection that the probe borrows.
        ConnectionPoolMetrics connectionPool = connectionPool();
        DatabaseMetrics databaseMetrics = database.measure();
        Instant startedAt = traffic.observingSince();
        Instant now = clock.instant();
        return new SystemMetrics(
                now,
                startedAt,
                Duration.between(startedAt, now).toSeconds(),
                version,
                databaseMetrics,
                traffic.read(),
                connectionPool,
                transactions(),
                memory());
    }

    /** The pool keeps working while it is read. Deriving the idle connections keeps the numbers consistent. */
    private ConnectionPoolMetrics connectionPool() {
        HikariPoolMXBean pool = dataSource.getHikariPoolMXBean();
        int active = pool.getActiveConnections();
        int total = Math.max(active, pool.getTotalConnections());
        return new ConnectionPoolMetrics(
                active, total - active, pool.getThreadsAwaitingConnection(), total, dataSource.getMaximumPoolSize());
    }

    private TransactionTotals transactions() {
        return new TransactionTotals(
                payments("posted"),
                payments("declined"),
                payments("replayed"),
                payments("key_conflict"),
                payments("rolled_back"));
    }

    /** Counted by the payment module, which this one must not depend on. */
    private long payments(String outcome) {
        return (long)
                meters.get("ledgerx.payments").tag("outcome", outcome).counter().count();
    }

    private static MemoryMetrics memory() {
        MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
        return new MemoryMetrics(heap.getUsed(), heap.getMax());
    }
}
