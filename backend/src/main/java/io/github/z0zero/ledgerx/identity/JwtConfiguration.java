package io.github.z0zero.ledgerx.identity;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import io.github.z0zero.ledgerx.shared.sandbox.SandboxProperties;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.List;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.util.StringUtils;

@Configuration(proxyBeanMethods = false)
class JwtConfiguration {

    private static final Logger log = LoggerFactory.getLogger(JwtConfiguration.class);
    private static final int MINIMUM_KEY_BYTES = 32;

    @Bean
    SecretKey accessTokenKey(SecurityProperties security, SandboxProperties sandbox) {
        byte[] key = keyBytes(security, sandbox);
        return new SecretKeySpec(key, "HmacSHA256");
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey accessTokenKey) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(accessTokenKey));
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey accessTokenKey) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(accessTokenKey)
                .macAlgorithm(MacAlgorithm.HS256)
                .build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(AccessTokens.ISSUER),
                new JwtClaimValidator<List<String>>(
                        JwtClaimNames.AUD, audience -> audience != null && audience.contains(AccessTokens.AUDIENCE))));
        return decoder;
    }

    private static byte[] keyBytes(SecurityProperties security, SandboxProperties sandbox) {
        if (StringUtils.hasText(security.jwtSecret())) {
            byte[] key = security.jwtSecret().getBytes(StandardCharsets.UTF_8);
            if (key.length < MINIMUM_KEY_BYTES) {
                throw new IllegalStateException("LEDGERX_JWT_SECRET must be at least 32 bytes long");
            }
            return key;
        }
        if (!sandbox.enabled()) {
            throw new IllegalStateException("LEDGERX_JWT_SECRET is required outside the sandbox environment");
        }
        log.warn("No LEDGERX_JWT_SECRET configured. Using a random key, access tokens become invalid on restart.");
        byte[] key = new byte[MINIMUM_KEY_BYTES];
        new SecureRandom().nextBytes(key);
        return key;
    }
}
