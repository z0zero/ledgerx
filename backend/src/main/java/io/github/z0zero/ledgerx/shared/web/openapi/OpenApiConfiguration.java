package io.github.z0zero.ledgerx.shared.web.openapi;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
@ConditionalOnBooleanProperty("springdoc.api-docs.enabled")
class OpenApiConfiguration {

    private static final String ACCESS_TOKEN = "accessToken";

    @Bean
    OpenAPI ledgerxApi() {
        return new OpenAPI()
                .info(new Info().title("LedgerX API").version("v1").description("""
                        Wallets with virtual rupiah on a double-entry ledger. There is no real money in this sandbox.

                        **How to try it out**

                        1. If LedgerX is open in this browser, call `POST /api/v1/auth/refresh`. It gives you a token for the \
                        wallets that you see there. Otherwise call `POST /api/v1/auth/demo` with the body `{}`. It opens a \
                        new workspace with two wallets and Rp100.000, and this browser leaves the one it had.
                        2. Copy the `accessToken` of the response, press **Authorize** and paste it.

                        **Conventions**

                        - Amounts are whole rupiah.
                        - Every money movement needs an `Idempotency-Key`. A repeated request with the same key gets the \
                        original answer and moves nothing.
                        - Errors are `application/problem+json` documents. Rely on their `code`, not on their text.
                        - Every operation can also fail with 500 `INTERNAL_ERROR` or, while the database is busy, with 503 \
                        `TEMPORARILY_UNAVAILABLE`.
                        """))
                .servers(List.of(new Server().url("/")))
                .components(new Components()
                        .addSecuritySchemes(
                                ACCESS_TOKEN,
                                new SecurityScheme()
                                        .type(SecurityScheme.Type.HTTP)
                                        .scheme("bearer")
                                        .bearerFormat("JWT")
                                        .description("The `accessToken` of a session.")))
                .addSecurityItem(new SecurityRequirement().addList(ACCESS_TOKEN));
    }
}
