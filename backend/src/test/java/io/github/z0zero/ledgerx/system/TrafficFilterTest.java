package io.github.z0zero.ledgerx.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

import io.github.z0zero.ledgerx.system.SystemMetrics.TrafficMetrics;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class TrafficFilterTest {

    private final TrafficWindow window = new TrafficWindow(Clock.systemUTC());
    private final TrafficFilter filter = new TrafficFilter(window);

    @Test
    void measuresHowLongTheRequestTook() throws Exception {
        send("/api/v1/transfers", (request, response) -> sleep(20));

        TrafficMetrics traffic = window.read();
        assertThat(traffic.requests()).isEqualTo(1);
        assertThat(traffic.latencyMs().max()).isBetween(19.0, 5_000.0);
    }

    @Test
    void countsByTheStatusOfTheResponse() throws Exception {
        send("/api/v1/wallets", (request, response) -> ((HttpServletResponse) response).setStatus(404));
        send("/api/v1/wallets", (request, response) -> ((HttpServletResponse) response).sendError(503));

        TrafficMetrics traffic = window.read();
        assertThat(traffic.clientErrors()).isEqualTo(1);
        assertThat(traffic.serverErrors()).isEqualTo(1);
    }

    /** The container answers with status 500, but only after the filter is done. */
    @Test
    void anEscapedExceptionIsAServerError() {
        IOException failure = new IOException("connection reset");

        assertThatExceptionOfType(IOException.class)
                .isThrownBy(() -> send("/api/v1/wallets", (request, response) -> {
                    throw failure;
                }))
                .isSameAs(failure);
        assertThat(window.read().serverErrors()).isEqualTo(1);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/api/v1/system/metrics",
                "/api/v1/sandbox/simulations",
                "/actuator/health",
                "/v3/api-docs",
                "/swagger-ui/index.html"
            })
    void leavesOutWhatIsNotApiTraffic(String path) throws Exception {
        send(path, (request, response) -> {});

        assertThat(window.read().requests()).isZero();
    }

    private void send(String path, FilterChain chain) throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", path);
        request.setServletPath(path);
        filter.doFilter(request, new MockHttpServletResponse(), chain);
    }

    private static void sleep(long milliseconds) {
        try {
            Thread.sleep(milliseconds);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        }
    }
}
