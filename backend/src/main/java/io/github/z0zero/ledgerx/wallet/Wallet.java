package io.github.z0zero.ledgerx.wallet;

import java.time.Instant;
import java.util.UUID;

public record Wallet(UUID id, String name, long balance, String currency, Instant createdAt) {}
