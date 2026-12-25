# 5. PostgreSQL enforces the invariants, not only the application

Status: accepted, December 2026

## Context

Checks in Java protect only the code paths that use them. A new query, a migration or a manual fix can bypass them, and
concurrency errors do not show in code review.

## Decision

The database rejects a commit that would violate an invariant, no matter who wrote the data.

| Invariant                                                                           | Mechanism                                                                                            |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Balances are never negative                                                         | `CHECK` constraints on accounts and entries                                                          |
| Ledger rows never change                                                            | Triggers reject `UPDATE`, `DELETE` and `TRUNCATE`; the application role has no such privilege either |
| A posted transaction has one matching debit and credit, a declined one has none     | Deferred constraint trigger                                                                          |
| Money enters by top-ups only, and transfers move it between wallets                 | Deferred constraint trigger that compares the type with both accounts                                |
| Every entry continues the balance of the entry before it, and the one after it fits | Deferred constraint trigger that locks the account                                                   |
| The stored balance equals the latest entry                                          | Deferred constraint trigger                                                                          |
| Money never crosses workspaces                                                      | Composite foreign keys that include the workspace                                                    |
| An idempotency key belongs to one transaction                                       | Primary key and deferred foreign key                                                                 |

There are two database roles. Flyway connects as the owner. The application connects as `ledgerx_app`, which owns
nothing, can only insert ledger rows, cannot choose the id of an entry and can update a handful of columns.

The triggers compare new rows with everything that others have committed. That works at READ COMMITTED only, where every
statement sees the latest state, so they turn away writers at any other isolation level.

## Consequences

- Tests attack the database directly with SQL and prove that it refuses (`LedgerIntegrityIT`), including a writer that
  ignores the locks.
- Every commit runs a few indexed lookups more.
- The rules exist twice, in Java for good error messages and in SQL as the last line of defence.
- The backend container also holds the password of the owner, because it runs the migrations at startup. The second role
  limits what an injected SQL statement could do. It does not protect against somebody who controls the whole process,
  because the owner of the schema can remove its triggers. A production setup would run migrations as a separate job.

## Alternatives considered

- **Application checks only**: during development, a deliberately careless writer without locks was able to spend the
  same balance twice until the trigger looked at both neighbours of an entry. That is the kind of mistake the database
  should catch.
- **Row level security**: every lookup for a user already contains the workspace, and composite keys protect writes. It
  would add a third mechanism for the same rule.
