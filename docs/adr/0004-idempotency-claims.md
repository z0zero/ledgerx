# 4. Idempotency keys are claimed in the transaction that moves the money

Status: accepted, December 2026

## Context

A client that does not receive an answer has to be able to send the same payment again without paying twice. Retries can
arrive while the first request is still running, and a key can be reused by mistake for a different payment.

## Decision

Top-ups and transfers require an `Idempotency-Key` header. The first statement that writes anything is

```sql
INSERT INTO idempotency_record (...) VALUES (...) ON CONFLICT DO NOTHING
```

in the same transaction that moves the money.

- **A duplicate arrives while the first request is running**: the insert waits for the first transaction. If that
  commits, the duplicate is answered with the original result. If it rolls back, the duplicate becomes the first
  request.
- **The key belongs to a different payload**: the record holds a SHA-256 fingerprint of the original request. A mismatch
  is answered with 422 `IDEMPOTENCY_KEY_REUSED`.
- **Replay**: the record stores the id of the transaction, not the response. The answer is built again from the
  immutable ledger row, with the same status and body, plus the header `Idempotency-Replayed: true`. Declined transfers
  are replayed as well.
- **Failure**: a rollback removes the claim together with everything else, so retrying with the same key is always safe.

The foreign key from the claim to the transaction is checked at commit. A committed claim therefore always points to a
decided transaction.

## Consequences

- There is no state "in progress" that could get stuck, no lock service and no second store that could disagree with the
  ledger.
- A duplicate occupies a database connection while it waits. Every wait for a lock ends after 5 seconds
  (`lock_timeout`).
- Keys never expire. A real payment system would archive them after an agreed period.

## Alternatives considered

- **Redis with a time to live**: a second system that can lose the key or keep it although the payment was rolled back.
- **Storing the serialized response**: duplicates ledger data and would freeze old response formats.
