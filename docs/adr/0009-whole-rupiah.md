# 9. Amounts are whole rupiah in 64-bit integers

Status: accepted, December 2026

## Context

Floating point numbers cannot represent most decimal amounts. ISO 4217 defines two decimals for the rupiah, but sen are
not in circulation and Indonesian payment systems settle whole rupiah.

## Decision

- The smallest unit is Rp1. Amounts are `bigint` in PostgreSQL and a `Money` type around a `long` in Java, with
  arithmetic that fails on overflow.
- In JSON, amounts are integers. `10000.5`, `1e4` and `"10000"` are rejected with 400 instead of being rounded or
  converted.
- No balance can exceed 9,007,199,254,740,991, the largest integer that JavaScript represents exactly.
- An architecture test forbids floating point and decimal types in every field, parameter and return value of the
  modules that handle money.

## Consequences

- No rounding exists anywhere in the system, so there is nothing to explain or to reconcile.
- Supporting a currency with minor units means storing the number of decimals per currency and treating the integer as
  minor units.

## Alternatives considered

- **`numeric` and `BigDecimal`**: precise, but every operation needs a decision about scale and rounding that whole
  rupiah do not have.
- **Decimal strings in JSON**: avoid precision problems in all clients, but make the API less natural and invite
  conversions.
