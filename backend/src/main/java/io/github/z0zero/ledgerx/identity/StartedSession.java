package io.github.z0zero.ledgerx.identity;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;

/** A new session on its way to the browser. The session token leaves the server only here, inside the cookie. */
public record StartedSession(Session session, ResponseCookie cookie) {

    /** Adds the cookie to the response and returns what belongs into its body. */
    public Session deliver(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        return session;
    }
}
