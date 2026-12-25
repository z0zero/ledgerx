# 1. One deployable application with enforced module boundaries

Status: accepted, December 2026

## Context

A transfer touches wallets, ledger accounts and idempotency keys, and all of it has to commit or roll back together. The
project is built and operated by one person.

## Decision

LedgerX is one Spring Boot application with one database. The code is organized by feature: `identity`, `workspace`,
`wallet`, `payment`, `ledger`, `activity`, `system` and `sandbox`. Each module exposes a few public classes and keeps
entities and repositories package-private.

The allowed dependencies are written down as tests (`ArchitectureTest`, ArchUnit). For example, no module may depend on
`sandbox`, so fault injection and demo data can never become part of the payment path. A violation fails the build.

## Consequences

- One local database transaction covers a complete transfer. There are no sagas, outboxes or eventual consistency to
  reason about.
- Modules can be read, tested and reviewed one at a time, and the boundaries show where the application could be split
  later.
- All modules scale and fail together. That is acceptable for this workload.
- The tests know the boundaries of the code, not those of the tables. The sandbox crosses them on purpose: its own SQL
  looks into the tables of the ledger and the wallets, because a judge that asked the code under examination would
  confirm its mistakes. It never commits a change there.

## Alternatives considered

- **Microservices**: would turn the central invariant, atomic transfers, into a distributed problem without any benefit
  at this size.
- **Layered packages** (`controller`, `service`, `repository`): would hide which feature a class belongs to and make
  every class public.
