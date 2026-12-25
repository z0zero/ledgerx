# Architecture

LedgerX is a modular monolith: one Spring Boot application, one PostgreSQL database and a React application that is
served by nginx. The reasons behind the main decisions are recorded in [adr/](adr/README.md).

- [Running system](#running-system)
- [Modules](#modules)
- [A transfer, step by step](#a-transfer-step-by-step)
- [A simulation, step by step](#a-simulation-step-by-step)
- [Data model](#data-model)
- [Security](#security)
- [Failure handling](#failure-handling)
- [Limits of the design](#limits-of-the-design)

## Running system

```mermaid
flowchart LR
    visitor([Visitor])
    client([API client])
    subgraph compose [Docker Compose]
        web["frontend<br/>nginx and React<br/>port 3000"]
        api["backend<br/>Spring Boot<br/>port 8080"]
        db[("database<br/>PostgreSQL 18")]
    end
    visitor -->|browser| web
    web -->|"/api, /actuator/health,<br/>/swagger-ui, /v3/api-docs"| api
    client -->|HTTP and JSON| api
    api -->|"ledgerx_app: runtime"| db
    api -->|"ledgerx_owner: migrations at startup"| db
    api -.->|simulations| api
```

The browser talks to one origin only. nginx forwards API calls, so no CORS configuration and no cross-site cookies are
needed. The database is not reachable from outside the Compose network. Simulations are clients of the public API as
well: the backend sends their requests to itself over the loopback interface.

## Modules

```mermaid
flowchart TD
    sandbox --> payment
    sandbox --> identity
    sandbox --> wallet
    sandbox --> ledger
    sandbox --> activity
    payment --> wallet
    payment --> identity
    payment --> ledger
    wallet --> ledger
    wallet --> activity
    ledger --> activity
    activity --> workspace
    identity --> workspace
    system
```

All modules may also use `shared`, and all except `system` may use `workspace`. `ArchitectureTest` checks these rules on
every build, together with the absence of cycles.

| Module      | Responsibility                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| `shared`    | Money, identifiers, request ids, problem responses                                                   |
| `workspace` | The isolation boundary: one active workspace per user                                                |
| `identity`  | Users, sign-in, sessions, access tokens, security rules                                              |
| `ledger`    | Accounts, transactions, entries, posting, search, reconciliation                                     |
| `wallet`    | Wallets as the product view of ledger accounts                                                       |
| `payment`   | Top-ups and transfers with idempotency                                                               |
| `activity`  | Feed that other modules contribute to                                                                |
| `system`    | Operational metrics                                                                                  |
| `sandbox`   | Demo access, fixtures, reset, fault injection, simulations. Present only when the sandbox mode is on |

## A transfer, step by step

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant P as Payments
    participant E as PostingEngine
    participant D as PostgreSQL

    C->>P: POST /transfers with Idempotency-Key
    P->>D: BEGIN
    P->>D: find both wallets in the caller's workspace
    P->>D: INSERT idempotency claim ON CONFLICT DO NOTHING
    Note over P,D: A duplicate waits here until the first request has ended
    alt key was used before
        P->>D: read the claim and its transaction
        P-->>C: original answer, or 422 if the payload differs
    else key is new
        P->>E: post
        E->>D: lock both accounts, ordered by id
        alt balance is too low
            E->>D: INSERT declined transaction with the available balance
        else balance is sufficient
            E->>D: INSERT transaction
            E->>D: INSERT debit entry, UPDATE source balance
            E->>D: INSERT credit entry, UPDATE destination balance
        end
        P->>D: COMMIT
        Note over E,D: Deferred triggers verify balances and entries before the commit succeeds
        P-->>C: 201 Created, or 422 Insufficient funds
    end
```

A declined transfer is a decision, not an error. It is committed, so it appears in the history and is replayed for
retries with the same key. Everything else that goes wrong rolls back completely, including the idempotency claim. The
one case in which a client cannot know is a connection that breaks during the commit, see
[failure handling](#failure-handling).

## A simulation, step by step

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant S as Simulation engine
    participant A as Public API
    participant D as PostgreSQL

    B->>S: POST /sandbox/simulations
    S->>S: validate, build the request plan, calculate the expected outcome
    S->>D: create the run and fresh, funded wallets
    par released together
        S->>A: request 1 over HTTP
        S->>A: request 2 over HTTP
        S->>A: request n over HTTP
    end
    A->>D: one transaction per request
    A-->>S: responses with status, request id and duration
    S->>D: read balances, transactions and entries, reconcile
    S->>S: compare expected and observed
    S->>D: store the result
    S-->>B: run with checks and every request and response
```

The browser replays the result in the order in which the ledger decided. That order comes from timestamps that were
taken while the accounts were locked, not from the arrival of the responses.

## Data model

```mermaid
erDiagram
    app_user ||--o{ auth_session : "signs in with"
    app_user ||--o{ workspace : owns
    workspace ||--o{ ledger_account : contains
    workspace ||--o{ ledger_transaction : contains
    workspace ||--o{ simulation_run : contains
    ledger_account ||--o| wallet : "is presented as"
    simulation_run |o--o{ wallet : "uses"
    ledger_account ||--o{ ledger_transaction : "is debited by"
    ledger_account ||--o{ ledger_transaction : "is credited by"
    ledger_transaction ||--o{ ledger_entry : "has two or none"
    ledger_account ||--o{ ledger_entry : "is changed by"
    ledger_transaction ||--o| idempotency_record : "answers"

    app_user {
        uuid id PK
        varchar kind "REGISTERED, DEMO, SIMULATED"
        varchar email UK
        varchar password_hash
    }
    auth_session {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK "SHA-256"
        timestamptz expires_at
        timestamptz revoked_at
    }
    workspace {
        uuid id PK
        uuid owner_id FK
        varchar status "ACTIVE or ARCHIVED"
    }
    ledger_account {
        uuid id PK
        uuid workspace_id FK
        varchar kind "WALLET or FUNDING_SOURCE"
        bigint balance "0 or more"
    }
    wallet {
        uuid id PK "same as the account"
        varchar name
        varchar purpose "STANDARD or SIMULATION"
        uuid simulation_run_id FK
    }
    ledger_transaction {
        uuid id PK
        varchar type "TOP_UP or TRANSFER"
        varchar status "POSTED or DECLINED"
        bigint amount
        uuid debit_account_id FK
        uuid credit_account_id FK
        bigint available_balance "when declined"
        varchar request_id
        uuid correlation_id "simulation run"
    }
    ledger_entry {
        bigint id PK
        uuid transaction_id FK
        uuid account_id FK
        varchar direction "DEBIT or CREDIT"
        bigint amount
        bigint balance_after
    }
    idempotency_record {
        uuid workspace_id PK
        varchar idempotency_key PK
        varchar request_hash "SHA-256"
        uuid transaction_id FK
    }
    simulation_run {
        uuid id PK
        integer run_number
        varchar scenario
        varchar status
        jsonb config
        jsonb result
    }
```

Foreign keys between tables of a workspace include the workspace id, so they can never point into the data of another
user. Only `correlation_id` is not a foreign key: in the scenario `Unauthorized access`, a run also funds the wallet of
a second person. The rules that PostgreSQL enforces beyond keys are listed in
[ADR 5](adr/0005-integrity-in-postgresql.md).

## Security

- Requests are denied by default. Public are only the auth endpoints, the health check and, in sandbox mode, the API
  documentation.
- Whatever a request asks for is looked up in the active workspace of the authenticated user. Data of others is answered
  with 404, exactly like data that does not exist.
- Access tokens carry scopes: `wallet` for the own wallets and ledger, `sandbox` for sandbox features. The scope
  `simulation`, which allows fault injection, exists only in tokens that the simulation engine creates for itself. They
  are never returned or stored.
- Demo access, reset, simulations and fault injection are Spring beans that exist only when `LEDGERX_SANDBOX_ENABLED` is
  true. The default is false.
- Problem responses contain a code, a sentence and a request id. Stack traces, SQL and class names stay in the log.

## Failure handling

| Situation                                         | Answer                                            | State afterwards                                                                                                                     |
| ------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Not enough money                                  | 422 `INSUFFICIENT_FUNDS`                          | The decision is recorded, no money moved                                                                                             |
| Same key, same payload                            | Original answer with `Idempotency-Replayed: true` | Unchanged                                                                                                                            |
| Same key, different payload                       | 422 `IDEMPOTENCY_KEY_REUSED`                      | Unchanged                                                                                                                            |
| Crash between debit and credit                    | 500                                               | Rolled back completely, the key is free again                                                                                        |
| Lock, statement or connection timeout             | 503 with `Retry-After`                            | Rolled back completely, the key is free again                                                                                        |
| Connection to the database breaks or stays silent | 503 with `Retry-After`                            | Rolled back, unless the commit was already on its way. The same key tells: it carries out the request or repeats the original answer |
| Client gives up before the answer arrives         | None                                              | The next request with the same key returns the result                                                                                |

## Limits of the design

- **One instance.** The permits for simulations, the limit for demo sessions and the sign-in throttle live in memory.
  The ledger itself is safe with several instances, because all of its rules are enforced through the database.
- **One currency, one kind of transfer.** There are no fees, holds, reversals or external payment systems.
- **Wallets are hot rows.** Transfers of the same wallet run one after the other, and so do the top-ups of a workspace.
- **Nothing is cleaned up.** Sessions that have ended, the users of old demo sessions and archived workspaces stay in
  the database until it is removed.
- **The web application remembers payments without an answer only until it is loaded again.** The form opens with such a
  payment and offers to try it again with the same idempotency key, so the money cannot move twice. After a reload, and
  in other tabs, the key is not known, and the same payment entered again is a new one. Only the ledger tells whether
  the first one has moved money, and the message about the missing answer says so. A payment that still waits for a lock
  appears there a few seconds later.
- **Reconciliation reads the whole workspace.** That is fast for a sandbox. A real ledger would reconcile in closed
  periods.
- **Visitors share one capacity.** The backend counts demo sessions, sign-ins and simulations of everybody together, and
  requests that wait for one busy wallet use up database connections that others need. The books stay correct, but
  somebody could slow down or lock out the others. nginx therefore limits what one address can take: per second five
  sign-ins or registrations and one demo session, at the same time two simulations and 60 requests. This does not help
  against many addresses, and behind another proxy nginx has to be told where to find the address of a visitor.
- **The backend trusts its clients to send at a normal speed.** Every request occupies a thread until it has arrived
  completely. nginx collects requests before it forwards them and gives up on clients that stay silent for ten seconds,
  and Compose opens port 8080 for the local machine only. nginx itself has room for about a thousand connections per
  processor, so a public deployment needs protection against floods of connections in front of it.
