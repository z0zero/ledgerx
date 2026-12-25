package io.github.z0zero.ledgerx.shared.sandbox;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;

/** Registers a component only in the sandbox environment. Elsewhere the code is not reachable at all. */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@ConditionalOnBooleanProperty("ledgerx.sandbox.enabled")
public @interface ConditionalOnSandbox {}
