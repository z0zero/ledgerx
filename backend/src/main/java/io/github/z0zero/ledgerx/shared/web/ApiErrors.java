package io.github.z0zero.ledgerx.shared.web;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Documents the errors that follow from the business rules of an operation. Errors that follow from its path or its
 * signature, like a missing token or invalid input, are documented without being mentioned here.
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface ApiErrors {

    ErrorCode[] value();
}
