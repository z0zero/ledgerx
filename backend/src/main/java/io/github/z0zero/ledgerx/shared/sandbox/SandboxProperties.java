package io.github.z0zero.ledgerx.shared.sandbox;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Switches the sandbox environment. It is off by default, so demo access, simulations, fault injection and reset exist
 * only where they are asked for explicitly.
 */
@ConfigurationProperties("ledgerx.sandbox")
public record SandboxProperties(boolean enabled) {}
