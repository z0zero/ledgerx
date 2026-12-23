package io.github.z0zero.ledgerx.shared.web.openapi;

import io.github.z0zero.ledgerx.shared.web.ApiErrors;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.shared.web.RequestId;
import io.swagger.v3.core.util.Json31;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.PathItem;
import io.swagger.v3.oas.models.Paths;
import io.swagger.v3.oas.models.headers.Header;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.responses.ApiResponses;
import io.swagger.v3.oas.models.tags.Tag;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** Completes the document that springdoc derives from the controllers with everything that holds for the whole API. */
@Component
@ConditionalOnBooleanProperty("springdoc.api-docs.enabled")
class ApiDocumentCustomizer implements OpenApiCustomizer {

    static final String EXAMPLE_REQUEST_ID = "req_4f1c9a2b7d3e";

    private static final String PUBLIC = "/api/v1/auth/";
    private static final List<String> SANDBOX = List.of("/api/v1/sandbox/", "/api/v1/system/");

    /** In the order in which a new user needs them. */
    private static final List<Tag> TAGS = List.of(
            tag("Authentication", "Open a demo session, or register and sign in."),
            tag("Wallets", "The wallets of your workspace and their history."),
            tag("Payments", "Top-ups and transfers. Both are safe to repeat."),
            tag("Ledger", "The immutable debit and credit entries behind every balance."),
            tag("Activity", "What happened recently in your workspace."),
            tag("Sandbox", "Experiments that send real requests to this API, and a fresh start."),
            tag("System", "The state of the running application."));

    private final RequestMappingHandlerMapping handlers;

    ApiDocumentCustomizer(@Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping handlers) {
        this.handlers = handlers;
    }

    @Override
    public void customise(OpenAPI document) {
        Components components = document.getComponents();
        requireAllMembersOfResponses(document);
        ProblemResponses problems = new ProblemResponses(components);
        document.getPaths()
                .forEach((path, item) -> item.readOperationsMap().forEach((method, operation) -> {
                    if (path.startsWith(PUBLIC)) {
                        operation.setSecurity(List.of());
                    }
                    problems.add(operation.getResponses(), errorsOf(path, method, operation));
                    operation.setResponses(sorted(operation.getResponses(), new ApiResponses()));
                }));
        addRequestIdToResponses(document);
        document.setPaths(sorted(document.getPaths(), new Paths()));
        components.setSchemas(sorted(components.getSchemas(), new LinkedHashMap<>()));
        components.setResponses(sorted(components.getResponses(), new LinkedHashMap<>()));
        Set<String> used = operations(document)
                .flatMap(operation -> operation.getTags().stream())
                .collect(Collectors.toSet());
        document.setTags(
                TAGS.stream().filter(tag -> used.contains(tag.getName())).toList());
    }

    private Set<ErrorCode> errorsOf(String path, PathItem.HttpMethod method, Operation operation) {
        Set<ErrorCode> errors = EnumSet.noneOf(ErrorCode.class);
        if (!path.startsWith(PUBLIC)) {
            errors.add(ErrorCode.UNAUTHENTICATED);
        }
        if (SANDBOX.stream().anyMatch(path::startsWith)) {
            errors.add(ErrorCode.ACCESS_DENIED);
        }
        if (operation.getParameters() != null) {
            errors.add(ErrorCode.VALIDATION_FAILED);
        }
        if (operation.getRequestBody() != null) {
            errors.add(ErrorCode.VALIDATION_FAILED);
            errors.add(ErrorCode.MALFORMED_REQUEST);
        }
        handlers.getHandlerMethods().forEach((mapping, handler) -> {
            ApiErrors declared = handler.getMethodAnnotation(ApiErrors.class);
            if (declared != null
                    && mapping.getPatternValues().contains(path)
                    && mapping.getMethodsCondition().getMethods().contains(RequestMethod.valueOf(method.name()))) {
                errors.addAll(Arrays.asList(declared.value()));
            }
        });
        return errors;
    }

    /** A response always contains every member of its record, with null where a value is missing. */
    private static void requireAllMembersOfResponses(OpenAPI document) {
        Map<String, Schema> schemas = document.getComponents().getSchemas();
        Set<String> sent = new HashSet<>();
        operations(document).forEach(operation -> collectSchemas(operation.getResponses(), schemas, sent));
        sent.forEach(name -> requireAllMembers(schemas.get(name)));
    }

    static void requireAllMembers(Schema<?> schema) {
        if (schema.getProperties() != null) {
            schema.setRequired(List.copyOf(schema.getProperties().keySet()));
        }
    }

    private static void collectSchemas(Object part, Map<String, Schema> schemas, Set<String> found) {
        for (String reference : Json31.mapper().valueToTree(part).findValuesAsText("$ref")) {
            String name = reference.replace(Components.COMPONENTS_SCHEMAS_REF, "");
            if (schemas.containsKey(name) && found.add(name)) {
                collectSchemas(schemas.get(name), schemas, found);
            }
        }
    }

    private static void addRequestIdToResponses(OpenAPI document) {
        Components components = document.getComponents();
        components.addHeaders(
                RequestId.HEADER,
                new Header()
                        .description("Identifies this request in the log and in the ledger.")
                        .required(true)
                        .schema(new StringSchema().example(EXAMPLE_REQUEST_ID)));
        Stream.concat(
                        components.getResponses().values().stream(),
                        operations(document).flatMap(operation -> operation.getResponses().values().stream()))
                .filter(response -> response.get$ref() == null)
                .forEach(response -> {
                    response.addHeaderObject(RequestId.HEADER, new Header().$ref(RequestId.HEADER));
                    response.setHeaders(sorted(response.getHeaders(), new LinkedHashMap<>()));
                });
    }

    private static Stream<Operation> operations(OpenAPI document) {
        return document.getPaths().values().stream().flatMap(item -> item.readOperations().stream());
    }

    /** springdoc lists what it finds in no particular order. Sorted, a change of the API is a small change of the document. */
    private static <V, M extends Map<String, V>> M sorted(M unsorted, M empty) {
        empty.putAll(new TreeMap<>(unsorted));
        return empty;
    }

    private static Tag tag(String name, String description) {
        return new Tag().name(name).description(description);
    }
}
