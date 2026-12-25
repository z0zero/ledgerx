# 2. Double-entry ledger with materialized balances

Status: accepted, December 2026

## Context

A single `balance` column can say how much money a wallet holds, but not why. When it is wrong, nothing in the database
can prove it.

## Decision

Every movement is a transaction with exactly one debit and one credit entry of the same amount.

- Wallets are liabilities: the platform owes the money to the holder, so a credit increases a wallet.
- Virtual money enters through one funding source per workspace. It is an asset, so a debit increases it.
- A top-up debits the funding source and credits the wallet. A transfer debits one wallet and credits another.

Each account also stores its current balance, and each entry stores the balance after it. Both are written in the same
database transaction as the entries. Declined transfers are stored too, without entries and with the balance that was
available at that moment.

## Consequences

- Reading a balance or a page of history does not aggregate the ledger.
- Stored balances could drift from the entries. Three mechanisms guard against that: one component writes both
  (`PostingEngine`), PostgreSQL compares them at every commit ([ADR 5](0005-integrity-in-postgresql.md)), and
  reconciliation derives all balances again from the entries on request.
- The sum of all wallets always equals the balance of the funding source. Money cannot appear or disappear unnoticed.

## Alternatives considered

- **Derive balances from entries on every read**: simple and always right, but a balance check under lock would become
  slower with every transfer.
- **Event sourcing**: the ledger already is an append-only record of facts. A general event store would add machinery
  without adding evidence.
