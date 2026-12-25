package io.github.z0zero.ledgerx.shared.web;

import io.swagger.v3.oas.annotations.media.Schema;

/** The JSON object {@code {}}, for operations that need no input but still expect a JSON body. */
@Schema(types = "object")
public record EmptyRequest() {}
