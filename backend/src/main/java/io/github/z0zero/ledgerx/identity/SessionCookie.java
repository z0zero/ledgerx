package io.github.z0zero.ledgerx.identity;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import org.jspecify.annotations.Nullable;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.web.util.WebUtils;

/**
 * Carries the session token. Scripts cannot read the cookie, requests from other sites never include it, and only the auth
 * endpoints receive it.
 */
@Component
public class SessionCookie {

    static final String NAME = "ledgerx_session";

    private static final String PATH = "/api/v1/auth";

    private final SecurityProperties security;

    SessionCookie(SecurityProperties security) {
        this.security = security;
    }

    /** The token that came with the request, or null. It may belong to a session that has already ended. */
    public static @Nullable String tokenIn(HttpServletRequest request) {
        Cookie cookie = WebUtils.getCookie(request, NAME);
        return cookie == null ? null : cookie.getValue();
    }

    ResponseCookie holding(SessionToken token) {
        return cookie(token.value(), security.sessionLifetime());
    }

    /** Makes the browser forget the token. */
    ResponseCookie cleared() {
        return cookie("", Duration.ZERO);
    }

    private ResponseCookie cookie(String value, Duration maxAge) {
        return ResponseCookie.from(NAME, value)
                .httpOnly(true)
                .secure(security.cookieSecure())
                .sameSite("Strict")
                .path(PATH)
                .maxAge(maxAge)
                .build();
    }
}
