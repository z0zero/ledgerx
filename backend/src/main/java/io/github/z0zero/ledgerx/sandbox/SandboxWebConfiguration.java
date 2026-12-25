package io.github.z0zero.ledgerx.sandbox;

import io.github.z0zero.ledgerx.shared.sandbox.ConditionalOnSandbox;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration(proxyBeanMethods = false)
@ConditionalOnSandbox
class SandboxWebConfiguration implements WebMvcConfigurer {

    private final FaultInjection faultInjection;

    SandboxWebConfiguration(FaultInjection faultInjection) {
        this.faultInjection = faultInjection;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(faultInjection).addPathPatterns("/api/v1/transfers");
    }
}
