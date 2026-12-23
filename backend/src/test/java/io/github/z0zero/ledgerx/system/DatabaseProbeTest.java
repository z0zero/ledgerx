package io.github.z0zero.ledgerx.system;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.system.SystemMetrics.DatabaseMetrics;
import io.github.z0zero.ledgerx.system.SystemMetrics.DatabaseStatus;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

class DatabaseProbeTest {

    private static final DatabaseMetrics DOWN = new DatabaseMetrics(DatabaseStatus.DOWN, null, null);

    @Test
    void reportsADatabaseThatRefusesConnections() throws Exception {
        int closedPort;
        try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            closedPort = socket.getLocalPort();
        }

        assertThat(probe(closedPort).measure()).isEqualTo(DOWN);
    }

    /** The kernel accepts the connection, but nobody ever answers. The driver alone would wait forever. */
    @Test
    void givesUpOnADatabaseThatDoesNotAnswer() throws Exception {
        try (ServerSocket silentServer = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            long startedAt = System.nanoTime();

            DatabaseMetrics result = probe(silentServer.getLocalPort()).measure();

            Duration waited = Duration.ofNanos(System.nanoTime() - startedAt);
            assertThat(result).isEqualTo(DOWN);
            assertThat(waited).isBetween(DatabaseProbe.DEADLINE, DatabaseProbe.DEADLINE.plusSeconds(1));
            assertThatTheConnectionIsClosed(silentServer);
        }
    }

    /** Otherwise every look at the page would leave another blocked thread and an open socket behind. */
    private static void assertThatTheConnectionIsClosed(ServerSocket server) throws Exception {
        try (Socket connection = server.accept()) {
            connection.setSoTimeout(2_000);
            InputStream received = connection.getInputStream();
            assertThat(received.readAllBytes())
                    .as("startup message of the driver")
                    .isNotEmpty();
        }
    }

    private static DatabaseProbe probe(int port) {
        return new DatabaseProbe(
                new DriverManagerDataSource("jdbc:postgresql://127.0.0.1:" + port + "/ledgerx", "nobody", "nothing"));
    }
}
