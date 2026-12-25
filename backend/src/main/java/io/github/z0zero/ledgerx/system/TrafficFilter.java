package io.github.z0zero.ledgerx.system;

import io.github.z0zero.ledgerx.shared.web.Problems;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Measures the API from outside the security filters, so requests they refuse count as well. Not counted are the page that
 * shows the result and the sandbox, whose simulations wait for the requests they send. Those requests are counted here one
 * by one.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
class TrafficFilter extends OncePerRequestFilter {

    private final TrafficWindow traffic;

    TrafficFilter(TrafficWindow traffic) {
        this.traffic = traffic;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getServletPath();
        return !path.startsWith("/api/") || path.startsWith("/api/v1/system/") || path.startsWith("/api/v1/sandbox/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long startedAt = System.nanoTime();
        // Stays as it is if an exception escapes, which the container turns into an error page later.
        RequestResult result = RequestResult.SERVER_ERROR;
        try {
            chain.doFilter(request, response);
            result = RequestResult.of(response.getStatus(), Problems.codeOf(request));
        } finally {
            traffic.record(Duration.ofNanos(System.nanoTime() - startedAt), result);
        }
    }
}
