package io.github.z0zero.ledgerx.payment;

import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.springframework.http.HttpHeaders;

/** Documents what all operations that move money have in common. */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@Parameter(
        name = IdempotencyKey.HEADER,
        in = ParameterIn.HEADER,
        required = true,
        description =
                "Chosen by you, a new one for every payment. If you get no answer, repeat the request with the same key.",
        example = "payment-0001",
        schema = @Schema(type = "string", minLength = 8, maxLength = 80, pattern = "^[A-Za-z0-9._:-]*$"))
@ApiResponse(
        responseCode = "201",
        description = "The money moved.",
        useReturnTypeSchema = true,
        headers = {
            @Header(
                    name = HttpHeaders.LOCATION,
                    description = "Path of the transaction.",
                    required = true,
                    schema = @Schema(type = "string")),
            @Header(
                    name = PaymentController.REPLAYED_HEADER,
                    description = PaymentController.REPLAYED_DESCRIPTION,
                    schema = @Schema(type = "string", allowableValues = "true"))
        })
@interface MoneyMovement {}
