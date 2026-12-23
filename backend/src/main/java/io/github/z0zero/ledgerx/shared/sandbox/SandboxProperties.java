package io.github.z0zero.ledgerx.shared.sandbox;

import jakarta.validation.constraints.Positive;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Switches the sandbox environment. It is off by default, so demo access, simulations, fault injection and reset exist
 * only where they are asked for explicitly.
 *
 * @param demoSessionsPerMinute shared by all visitors. A limit per client address would not hold, because the address is
 *     either the one of the proxy or a header that the client can choose freely.
 */
@Validated
@ConfigurationProperties("ledgerx.sandbox")
public record SandboxProperties(
        boolean enabled, @DefaultValue("120") @Positive int demoSessionsPerMinute) {}
