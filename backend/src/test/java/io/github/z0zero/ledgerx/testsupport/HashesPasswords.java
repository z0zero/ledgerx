package io.github.z0zero.ledgerx.testsupport;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.junit.jupiter.api.parallel.ResourceLock;

/**
 * Marks test classes that register people or sign them in. The application hashes only two passwords at a time and turns
 * everybody else away after a short wait. These classes take turns, so the speed of the machine cannot fail a test.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@ResourceLock("password hashing")
public @interface HashesPasswords {}
