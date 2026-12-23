package io.github.z0zero.ledgerx.ledger;

import java.util.UUID;

public record AccountRef(UUID id, String name, AccountKind kind) {}
