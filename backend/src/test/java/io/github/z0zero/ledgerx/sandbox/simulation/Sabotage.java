package io.github.z0zero.ledgerx.sandbox.simulation;

import java.lang.reflect.Modifier;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.aopalliance.intercept.MethodInterceptor;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.beans.factory.FactoryBean;
import org.springframework.beans.factory.config.BeanPostProcessor;

/**
 * Breaks LedgerX on purpose. Defects are added and undone while the application is running, so all tests share one additional
 * application context.
 */
class Sabotage implements BeanPostProcessor {

    private static final Set<String> BREAKABLE = Set.of(
            "accountRepository",
            "faultInjection",
            "idempotencyClaims",
            "jwtDecoder",
            "payments",
            "postingEngine",
            "reconciliation",
            "runObserver",
            "wallets");

    private final Map<String, MethodInterceptor> defects = new ConcurrentHashMap<>();

    /**
     * Changes what a method does. The defect may still call the original, with other arguments or as if nothing was wrong.
     *
     * @param method the names of the bean and the method, for example {@code payments.transfer}
     */
    void replace(String method, MethodInterceptor defect) {
        defects.put(method, defect);
    }

    void undo() {
        defects.clear();
    }

    @Override
    public Object postProcessAfterInitialization(Object bean, String name) {
        // The factory of a repository arrives under the same name as the repository itself.
        if (!BREAKABLE.contains(name) || bean instanceof FactoryBean) {
            return bean;
        }
        ProxyFactory breakable = new ProxyFactory(bean);
        breakable.setProxyTargetClass(!Modifier.isFinal(bean.getClass().getModifiers()));
        breakable.addAdvice((MethodInterceptor) call -> {
            MethodInterceptor defect = defects.get(name + "." + call.getMethod().getName());
            return defect == null ? call.proceed() : defect.invoke(call);
        });
        return breakable.getProxy();
    }
}
