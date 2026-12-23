# 3. Row locks in a fixed order instead of optimistic retries

Status: accepted, December 2026

## Context

Two transfers of Rp80.000 from a wallet that holds Rp100.000 must not both succeed. The check of the balance and the
change of the balance have to be one step for everybody else.

## Decision

`PostingEngine` locks both accounts with a single locking `SELECT` that is ordered by account id, checks the balance,
and writes. The transaction runs at READ COMMITTED.

- The order is the same for every transfer, so A to B and B to A cannot wait for each other in a circle.
- PostgreSQL does the ordering. Java compares UUIDs differently, so sorting them in Java would not be the same order
  everywhere.
- The timestamp of a transaction is taken after the locks are held. Timestamps therefore follow the order in which
  balances changed, unless somebody sets the clock of the server back. The ids of the entries always do, because the
  database assigns them.
- The repository offers no way to read an account entity without locking it, so no decision can be based on a stale
  copy.
- `lock_timeout` is 5 seconds for every lock. A request that cannot get one answers 503 with `Retry-After`, and nothing
  has been committed.

## Consequences

- Every request is decided exactly once. With 50 competing transfers there are no retries and no aborted attempts, only
  waiting.
- Transfers that share a wallet run one after the other. Throughput per wallet is bounded by the duration of one
  transaction. Transfers between different wallets never wait for each other's locks, except top-ups, which share the
  funding source of their workspace.
- A request that waits for a lock occupies one of the 20 database connections. If somebody sends hundreds of requests
  for one wallet at once, everybody else has to wait for a free connection. All results stay correct, but nothing
  divides the capacity fairly between users.

## Alternatives considered

- **Optimistic locking with a version column**: works well when conflicts are rare. Competing for the same balance is
  the main scenario here, so most attempts would fail and be repeated.
- **SERIALIZABLE isolation**: correct, but conflicts surface as aborted transactions that the application has to repeat.
- **A single conditional `UPDATE ... WHERE balance >= amount`**: prevents overdrafts, but the balance that led to a
  rejection could not be recorded reliably.
