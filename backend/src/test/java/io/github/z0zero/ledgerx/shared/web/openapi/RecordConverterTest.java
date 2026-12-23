package io.github.z0zero.ledgerx.shared.web.openapi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

import com.fasterxml.jackson.annotation.JsonValue;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import io.github.z0zero.ledgerx.shared.web.PageResponse;
import io.swagger.v3.core.converter.ModelConverters;
import io.swagger.v3.core.util.Json31;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.lang.reflect.Type;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.ResolvableType;

class RecordConverterTest {

    private final ModelConverters converters = new ModelConverters(true);

    @BeforeEach
    void register() {
        converters.addConverter(new RecordConverter());
    }

    enum Color {
        RED,
        GREEN
    }

    record Detail(String text) {}

    record Part(UUID id, @Nullable Color color, @Nullable Detail detail) {}

    record Token(@JsonValue String value) {}

    record Sample(
            String text,
            @Nullable String optionalText,
            @Nullable Long optionalNumber,
            Color color,
            @Nullable Color optionalColor,
            Part part,
            @Nullable Part optionalPart,
            @Nullable List<Part> optionalParts,
            @Schema(types = {"integer", "string"}) Object numberOrText,
            @Schema(types = {"integer", "string"}) @Nullable Object optionalNumberOrText,

            @Schema(oneOf = {Long.class, String.class}) @Nullable
            Object optionalOneOfTwo,

            @Nullable Object anything,
            Token token,
            @NotBlank @Size(max = 40) String name) {}

    @Test
    void onlyNullableComponentsAllowNull() {
        assertProperty("text", """
                {"type": "string"}""");
        assertProperty("optionalText", """
                {"type": ["string", "null"]}""");
        assertProperty("optionalNumber", """
                {"type": ["integer", "null"], "format": "int64"}""");
        assertProperty("numberOrText", """
                {"type": ["integer", "string"]}""");
        assertProperty("optionalNumberOrText", """
                {"type": ["integer", "string", "null"]}""");
        assertProperty("optionalOneOfTwo", """
                {"oneOf": [{"type": "integer", "format": "int64"}, {"type": "string"}, {"type": "null"}]}""");
        assertProperty("anything", "{}");
    }

    /** The values of an enum are exhaustive, so null has to be one of them. */
    @Test
    void aNullableEnumListsNull() {
        assertProperty("color", """
                {"type": "string", "enum": ["RED", "GREEN"]}""");
        assertProperty("optionalColor", """
                {"type": ["string", "null"], "enum": ["RED", "GREEN", null]}""");
    }

    @Test
    void aNullableRecordIsAReferenceOrNull() {
        assertProperty("part", """
                {"$ref": "#/components/schemas/Part"}""");
        assertProperty("optionalPart", """
                {"oneOf": [{"$ref": "#/components/schemas/Part"}, {"type": "null"}]}""");
        assertProperty("optionalParts", """
                {"type": ["array", "null"], "items": {"$ref": "#/components/schemas/Part"}}""");
    }

    /** The converter sees the same description again for each of the three references in the sample. */
    @Test
    void aRecordThatIsUsedSeveralTimesIsDescribedOnce() {
        assertThat(schema("Part")).isEqualTo(json("""
                {
                  "type": "object",
                  "properties": {
                    "id": {"type": "string", "format": "uuid"},
                    "color": {"type": ["string", "null"], "enum": ["RED", "GREEN", null]},
                    "detail": {"oneOf": [{"$ref": "#/components/schemas/Detail"}, {"type": "null"}]}
                  }
                }"""));
    }

    @Test
    void aRecordThatIsWrittenAsOneValueHasTheTypeOfThatValue() {
        assertProperty("token", """
                {"type": "string"}""");
    }

    @Test
    void aTextThatMustNotBeBlankIsNotEmpty() {
        assertProperty("name", """
                {"type": "string", "minLength": 1, "maxLength": 40}""");
    }

    @Test
    void aPageIsNamedAfterItsItems() {
        Type page = ResolvableType.forClassWithGenerics(PageResponse.class, Detail.class)
                .getType();

        assertThat(converters.readAll(page)).containsOnlyKeys("DetailPage", "Detail");
    }

    record Order(Status status) {

        record Status(String text) {}
    }

    record Delivery(Status status) {

        record Status(int code) {}
    }

    record Shipment(Order order, Delivery delivery) {}

    /** Otherwise the description of one would be used for both. */
    @Test
    void refusesTwoRecordsWithTheSameName() {
        assertThatIllegalStateException()
                .isThrownBy(() -> converters.readAll(Shipment.class))
                .withMessageContaining(Order.Status.class.getName())
                .withMessageContaining(Delivery.Status.class.getName());
    }

    private void assertProperty(String name, String expected) {
        assertThat(schema("Sample").path("properties").path(name)).as(name).isEqualTo(json(expected));
    }

    private JsonNode schema(String name) {
        return Json31.mapper().valueToTree(converters.readAll(Sample.class).get(name));
    }

    private static JsonNode json(String text) {
        try {
            return Json31.mapper().readTree(text);
        } catch (JsonProcessingException exception) {
            throw new IllegalArgumentException(text, exception);
        }
    }
}
