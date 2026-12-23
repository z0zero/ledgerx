package io.github.z0zero.ledgerx.testsupport;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.junit.jupiter.api.parallel.ResourceLock;

/**
 * Marks test classes that run simulations. The sandbox runs three at a time and turns everybody else away without waiting.
 * These classes take turns, so an unexpected 429 is always a permit that was not given back, and no test has to try again.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@ResourceLock("simulation permits")
public @interface RunsSimulations {}
