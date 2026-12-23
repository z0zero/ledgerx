package io.github.z0zero.ledgerx.shared.web.openapi;

import com.fasterxml.jackson.databind.JavaType;
import io.github.z0zero.ledgerx.shared.web.PageResponse;
import io.swagger.v3.core.converter.AnnotatedType;
import io.swagger.v3.core.converter.ModelConverter;
import io.swagger.v3.core.converter.ModelConverterContext;
import io.swagger.v3.core.util.Json31;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.media.JsonSchema;
import io.swagger.v3.oas.models.media.Schema;
import jakarta.validation.constraints.NotBlank;
import java.lang.reflect.RecordComponent;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.stereotype.Component;

/**
 * Teaches swagger-core what it does not read from a record: that JSpecify's {@code @Nullable} allows null, and a readable name for
 * a page of something.
 */
@Component
@ConditionalOnBooleanProperty("springdoc.api-docs.enabled")
class RecordConverter implements ModelConverter {

    private static final Schema<?> NULL = new JsonSchema().typesItem("null");

    private final Map<String, JavaType> documented = new ConcurrentHashMap<>();

    @Override
    public @Nullable Schema<?> resolve(
            AnnotatedType annotated, ModelConverterContext context, Iterator<ModelConverter> chain) {
        JavaType type = Json31.mapper().constructType(annotated.getType());
        if (type.hasRawClass(PageResponse.class)) {
            annotated.setName(type.containedType(0).getRawClass().getSimpleName() + "Page");
        }
        Schema<?> schema = chain.next().resolve(annotated, context, chain);
        Schema<?> model = schema == null || schema.get$ref() == null
                ? schema
                : context.getDefinedModels().get(schema.get$ref().replace(Components.COMPONENTS_SCHEMAS_REF, ""));
        // A record may also be written as a single value, which has no properties.
        if (model != null && model.getProperties() != null && type.getRawClass().isRecord()) {
            requireUniqueName(model.getName(), type);
            for (RecordComponent component : type.getRawClass().getRecordComponents()) {
                model.getProperties()
                        .computeIfPresent(component.getName(), (name, property) -> refine(property, component));
            }
        }
        return schema;
    }

    /** Two records with the same simple name would silently share one description, which is wrong for one of them. */
    private void requireUniqueName(String name, JavaType type) {
        JavaType other = documented.putIfAbsent(name, type);
        if (other != null && !other.equals(type)) {
            throw new IllegalStateException("%s and %s have the same name in the API document. Rename one with @Schema."
                    .formatted(other.toCanonical(), type.toCanonical()));
        }
    }

    private static Schema<?> refine(Schema<?> property, RecordComponent component) {
        // swagger-core lets a @Size without a minimum overrule this constraint.
        if (component.getAnnotatedType().isAnnotationPresent(NotBlank.class)) {
            property.setMinLength(1);
        }
        return component.getAnnotatedType().isAnnotationPresent(Nullable.class) ? allowNull(property) : property;
    }

    private static Schema<?> allowNull(Schema<?> schema) {
        if (schema.get$ref() != null) {
            return new JsonSchema().addOneOfItem(schema).addOneOfItem(NULL);
        }
        if (schema.getOneOf() != null && !schema.getOneOf().contains(NULL)) {
            schema.addOneOfItem(NULL);
        }
        // Without a type everything is allowed already.
        if (schema.getTypes() != null) {
            schema.addType("null");
        }
        if (schema.getEnum() != null && !schema.getEnum().contains(null)) {
            schema.addEnumItemObject(null);
        }
        return schema;
    }
}
