package io.github.z0zero.ledgerx.shared.web;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import jakarta.validation.ReportAsSingleViolation;
import jakarta.validation.constraints.Pattern;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** Text in any language, without control characters, line separators and broken surrogate pairs, which PostgreSQL cannot store. */
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT, ElementType.ANNOTATION_TYPE})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = SingleLine.WholeCharacters.class)
@Pattern(regexp = "^[^\\x00-\\x1F\\x7F-\\x9F\\u2028\\u2029]*$")
@ReportAsSingleViolation
public @interface SingleLine {

    String message() default "Remove line breaks and control characters.";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    /**
     * Kept out of the pattern, which is part of the API document: JavaScript usually compares UTF-16 units and would find a
     * broken pair in every emoji.
     */
    class WholeCharacters implements ConstraintValidator<SingleLine, String> {

        @Override
        public boolean isValid(String text, ConstraintValidatorContext context) {
            return text == null
                    || text.codePoints().noneMatch(character -> Character.getType(character) == Character.SURROGATE);
        }
    }
}
