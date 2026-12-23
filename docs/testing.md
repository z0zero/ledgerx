# Testing

Money software is only as trustworthy as the evidence that it works. The tests of LedgerX follow three rules:

1. **Real PostgreSQL.** Everything about transactions, locks and constraints runs against PostgreSQL 18 in a container,
   with the same roles and migrations as the application. There is no in-memory database and there are no mocked
   repositories.
2. **Independent witnesses.** Tests check balances and entries with their own SQL instead of asking the code under test.
3. **The database is attacked directly.** The integrity rules have to hold for a client that ignores the application.

## Layers

| Layer       | Tools                            | Location                       | What it covers                                                                                                              |
| ----------- | -------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Unit        | JUnit, Mockito                   | `backend/src/test`, `*Test`    | Money arithmetic, fingerprints, expected outcomes, checks, metrics windows, module boundaries (ArchUnit)                    |
| Integration | JUnit, Testcontainers, real HTTP | `backend/src/test`, `*IT`      | Migrations, constraints, triggers, privileges, concurrency, idempotency, rollback, authorization, simulations, API document |
| Component   | Vitest, Testing Library          | `frontend/src`, `*.test.ts(x)` | Formatting, session handling, result presentation, forms, accessibility of interactive components                           |
| End to end  | Playwright, axe                  | `frontend/e2e`                 | User journeys on desktop and mobile against the running application, layout, accessibility                                  |

## Running the tests

The backend tests need Java 21 and Docker, the frontend tests need Node.js 22.22 or later.

```bash
cd backend
./mvnw verify
```

```bash
cd frontend
npm ci
npm run lint && npm test && npm run build
```

GitHub Actions runs all of them for every pull request and every push to `main`.

The end-to-end tests run against the complete application:

```bash
docker compose up --build --detach --wait
```

```bash
cd frontend
npx playwright install chromium
npm run test:e2e
```

## Where to look first

| Question                                                 | Test                                   |
| -------------------------------------------------------- | -------------------------------------- |
| Can the same balance be spent twice?                     | `PostingEngineIT`, `LedgerIntegrityIT` |
| What happens to simultaneous requests with the same key? | `IdempotencyIT`                        |
| Does a crash leave anything behind?                      | `SimulationPaymentsIT`                 |
| Can somebody change the ledger with SQL?                 | `LedgerIntegrityIT`                    |
| Can users reach data of others?                          | `WalletsIT`, `LedgerApiIT`             |
| Would the playground notice a broken LedgerX?            | `BrokenLedgerXIT`                      |

## Results

Measured on 23 December 2026 in a Linux container with 4 CPUs and 16 GB of memory.

| Suite                                            | Result                                     |
| ------------------------------------------------ | ------------------------------------------ |
| Backend, unit tests                              | 335 passed                                 |
| Backend, integration tests against PostgreSQL 18 | 349 passed                                 |
| Frontend, unit and component tests               | 585 passed                                 |
| End to end, desktop and mobile, with axe         | 85 passed, 2 skipped                       |
| Line and branch coverage of the backend (JaCoCo) | 98.6 % and 93.8 %, report in `target/site` |

The two skipped tests run on desktop only: phones have no keyboard to navigate with, and one of the tests goes through
all common widths by itself.

Coverage tells which code was executed, not whether a mistake in it would be noticed. `BrokenLedgerXIT` tests that. It
breaks LedgerX on purpose, for example by removing the row locks, by ignoring idempotency keys or by accepting forged
tokens, and expects the playground to report every one of these defects.

## What is not covered

- Browsers other than Chromium.
- HTTPS. The settings for it exist, but the tests use HTTP on the local machine.
- Several instances of the backend, see [limits of the design](architecture.md#limits-of-the-design).
- Histories with millions of transactions, and hardware that fails.
