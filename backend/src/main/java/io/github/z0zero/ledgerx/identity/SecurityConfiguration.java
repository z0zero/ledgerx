package io.github.z0zero.ledgerx.identity;

import static org.springframework.security.config.Customizer.withDefaults;

import io.github.z0zero.ledgerx.shared.sandbox.SandboxProperties;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.Problems;
import jakarta.servlet.DispatcherType;
import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.OAuth2ProtectedResourceMetadataFilter;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.DefaultSecurityFilterChain;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.firewall.RequestRejectedHandler;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;

@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {

    /**
     * Denies by default. API requests authenticate with a bearer token, which browsers never attach on their own, so
     * CSRF protection is not needed. The only cookie belongs to the auth endpoints, see {@code SessionCookie}.
     */
    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            SandboxProperties sandbox,
            AuthenticationEntryPoint authenticationEntryPoint,
            AccessDeniedHandler accessDeniedHandler) {
        DefaultSecurityFilterChain chain = http.csrf(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(requests -> {
                    requests.dispatcherTypeMatchers(DispatcherType.ERROR).permitAll();
                    requests.requestMatchers("/actuator/health/**").permitAll();
                    requests.requestMatchers(HttpMethod.POST, "/api/v1/auth/**").permitAll();
                    if (sandbox.enabled()) {
                        requests.requestMatchers("/swagger-ui/**", "/swagger-ui.html", "/v3/api-docs/**")
                                .permitAll();
                    }
                    requests.requestMatchers("/api/v1/sandbox/**", "/api/v1/system/**")
                            .hasAuthority(Scopes.authority(Scopes.SANDBOX));
                    requests.requestMatchers("/api/v1/**").hasAuthority(Scopes.authority(Scopes.WALLET));
                    requests.anyRequest().denyAll();
                })
                .oauth2ResourceServer(server -> server.jwt(withDefaults())
                        .authenticationEntryPoint(authenticationEntryPoint)
                        .accessDeniedHandler(accessDeniedHandler))
                .exceptionHandling(handling -> handling.authenticationEntryPoint(authenticationEntryPoint)
                        .accessDeniedHandler(accessDeniedHandler))
                .build();
        // Would tell everybody how to get tokens from an OAuth 2.0 server, but LedgerX issues its own.
        chain.getFilters().removeIf(OAuth2ProtectedResourceMetadataFilter.class::isInstance);
        return chain;
    }

    /**
     * Leaves access tokens unread where nobody needs one. A client that attaches its expired token to every request would
     * otherwise be turned away exactly where it could get a new one.
     */
    @Bean
    BearerTokenResolver bearerTokenResolver() {
        RequestMatcher withoutToken = new OrRequestMatcher(
                PathPatternRequestMatcher.pathPattern("/api/v1/auth/**"),
                PathPatternRequestMatcher.pathPattern("/actuator/health/**"));
        BearerTokenResolver authorizationHeader = new DefaultBearerTokenResolver();
        return request -> withoutToken.matches(request) ? null : authorizationHeader.resolve(request);
    }

    /** Answers what the firewall of Spring Security refuses, such as addresses with an encoded slash or a semicolon. */
    @Bean
    RequestRejectedHandler requestRejectedHandler(Problems problems) {
        return (request, response, exception) -> problems.write(
                ErrorCode.MALFORMED_REQUEST,
                "The method, the address or a header of the request is not allowed.",
                request,
                response);
    }

    /** Stores the name of the algorithm with every hash, so it can be replaced one day without locking anybody out. */
    @Bean
    PasswordEncoder passwordEncoder() {
        return new DelegatingPasswordEncoder("bcrypt", Map.of("bcrypt", new BCryptPasswordEncoder()));
    }

    @Bean
    AuthenticationEntryPoint authenticationEntryPoint(Problems problems) {
        return (request, response, exception) -> {
            response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
            problems.write(
                    ErrorCode.UNAUTHENTICATED, "The access token is missing, expired or invalid.", request, response);
        };
    }

    @Bean
    AccessDeniedHandler accessDeniedHandler(Problems problems) {
        return (request, response, exception) ->
                problems.write(ErrorCode.ACCESS_DENIED, "This session is not allowed to do that.", request, response);
    }
}
