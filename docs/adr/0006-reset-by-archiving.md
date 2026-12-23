# 6. A sandbox reset archives data instead of deleting it

Status: accepted, December 2026

## Context

Visitors should be able to start over at any time. The ledger is append-only, and an exception for resets would weaken
the property the project wants to demonstrate.

## Decision

All data of a user belongs to a workspace, and a user has exactly one active workspace. A reset marks the current
workspace as archived and opens a new one with fresh demo wallets. Nothing is updated or deleted in the ledger.

The workspace is also the isolation boundary. Whatever a request asks for is looked up in the active workspace of the
authenticated user, and composite foreign keys keep references inside it.

## Consequences

- The append-only rule needs no exceptions, not even for maintenance code.
- Links to archived wallets and transactions answer 404, just like links to somebody else's data.
- Archived workspaces use storage. For a disposable sandbox, removing the database volume is the clean-up.

## Alternatives considered

- **Deleting the rows of the user**: needs a privileged code path that can delete ledger records.
- **Compensating bookings back to the initial state**: realistic for accounting, but confusing for somebody who just
  wants a fresh start.
