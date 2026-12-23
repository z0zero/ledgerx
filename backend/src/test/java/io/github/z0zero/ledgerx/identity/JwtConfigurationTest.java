package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.shared.sandbox.SandboxProperties;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.security.oauth2.jwt.JwtDecoder;

class JwtConfigurationTest {

    @EnableConfigurationProperties({SecurityProperties.class, SandboxProperties.class})
    static class BoundProperties {}

    private final ApplicationContextRunner application =
            new ApplicationContextRunner().withUserConfiguration(JwtConfiguration.class, BoundProperties.class);

    @Test
    void theApplicationDoesNotStartWithoutASigningKey() {
        application.run(context -> assertThat(context)
                .getFailure()
                .rootCause()
                .hasMessage("LEDGERX_JWT_SECRET is required outside the sandbox environment"));
    }

    @Test
    void theSigningKeyMustBeLongEnough() {
        application
                .withPropertyValues("ledgerx.security.jwt-secret=" + "x".repeat(31))
                .run(context -> assertThat(context)
                        .getFailure()
                        .rootCause()
                        .hasMessage("LEDGERX_JWT_SECRET must be at least 32 bytes long"));
        application
                .withPropertyValues("ledgerx.security.jwt-secret=" + "x".repeat(32))
                .run(context -> assertThat(context).hasSingleBean(JwtDecoder.class));
    }

    @Test
    void theSandboxCreatesItsOwnKey() {
        application
                .withPropertyValues("ledgerx.sandbox.enabled=true")
                .run(context -> assertThat(context).hasSingleBean(JwtDecoder.class));
    }
}
