# Architecture decision records

Each record describes one decision that would be expensive to change, why it was made and what it costs.

| #                                       | Decision                                                             |
| --------------------------------------- | -------------------------------------------------------------------- |
| [0001](0001-modular-monolith.md)        | One deployable application with enforced module boundaries           |
| [0002](0002-double-entry-ledger.md)     | Double-entry ledger with materialized balances                       |
| [0003](0003-ordered-row-locks.md)       | Row locks in a fixed order instead of optimistic retries             |
| [0004](0004-idempotency-claims.md)      | Idempotency keys are claimed in the transaction that moves the money |
| [0005](0005-integrity-in-postgresql.md) | PostgreSQL enforces the invariants, not only the application         |
| [0006](0006-reset-by-archiving.md)      | A sandbox reset archives data instead of deleting it                 |
| [0007](0007-simulations-over-http.md)   | Simulations use the public HTTP API                                  |
| [0008](0008-tokens-and-sessions.md)     | Short-lived access tokens and a revocable session cookie             |
| [0009](0009-whole-rupiah.md)            | Amounts are whole rupiah in 64-bit integers                          |
