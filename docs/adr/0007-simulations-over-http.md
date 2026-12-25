# 7. Simulations use the public HTTP API

Status: accepted, December 2026

## Context

The playground claims to show how the system behaves under concurrency, retries and failures. A demo that calls a
service class directly, or that knows the result in advance, proves nothing.

## Decision

The simulation engine is an HTTP client of its own application. It sends real requests over the loopback interface
through authentication, validation, idempotency, locking and the commit in PostgreSQL. Concurrent requests run in
virtual threads that are released together.

The expected outcome is calculated before the run by a pure function. The actual outcome is observed afterwards: from
the HTTP responses, and from balances, transactions and entries that are read from PostgreSQL. A run passes only if both
agree, the ledger confirms every single answer down to transaction ids, amounts and balances, and the workspace
reconciles.

Fault injection throws an exception inside the real posting transaction. The header that requests it is accepted only
from tokens of the engine, and the code does not exist when the sandbox mode is off.

## Consequences

- A run can fail. `BrokenLedgerXIT` breaks the application in many ways, among them a missing lock, ignored idempotency
  keys, an unverified signature and answers that do not match the ledger. It checks that every run is reported as failed
  for the right reason.
- Durations include the complete stack and vary between runs. They are measurements, not benchmarks: client and server
  share one machine.
- One simulation occupies up to 50 server threads for a moment. Limits apply per user and for the whole sandbox.
- `Requests in flight at once` is what the client sees: how many requests were on their way at the same time. Whether
  the database transactions overlapped too depends on the machine. With four processors they did in 58 of 60 runs with
  two requests, and in all of 65 runs with ten or more.
- A request without an answer after 15 seconds makes the run fail. An overloaded server may still carry it out later, so
  the balances of such a run can change after the result was recorded.

## Alternatives considered

- **Calling services directly**: faster, but it would skip security, validation, serialization and the HTTP status codes
  the playground displays.
- **Generating load in the browser**: browsers allow about six connections per host, so 50 requests would never be
  concurrent.
