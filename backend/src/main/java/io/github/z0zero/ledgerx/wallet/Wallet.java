package io.github.z0zero.ledgerx.wallet;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

public record Wallet(
        UUID id,
        String name,
        long balance,
        @Schema(allowableValues = "IDR") String currency,
        Instant createdAt) {}
