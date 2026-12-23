package io.github.z0zero.ledgerx.identity;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * @param jwtSecret HMAC key for access tokens, at least 32 bytes. Optional in the sandbox only.
 * @param sessionLifetime absolute lifetime of a session, independent of activity
 * @param cookieSecure must be true wherever the application is served over HTTPS
 */
@ConfigurationProperties("ledgerx.security")
record SecurityProperties(
        String jwtSecret,
        @DefaultValue("10m") Duration accessTokenLifetime,
        @DefaultValue("7d") Duration sessionLifetime,
        @DefaultValue("true") boolean cookieSecure) {}
