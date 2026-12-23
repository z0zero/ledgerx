# Testing

Money software is only as trustworthy as the evidence that it works. The tests of LedgerX follow three rules:

1. **Real PostgreSQL.** Everything about transactions, locks and constraints runs against PostgreSQL 18 in a container,
   with the same roles and migrations as the application. No in-memory database and no mocked repository stands in for
   it.
2. **Independent witnesses.** Tests check balances and entries with their own SQL instead of asking the code under test.
3. **The database is attacked directly.** The integrity rules have to hold for a client that ignores the application.

## Layers

| Layer       | Tools                            | Location                       | What it covers                                                                                                                   |
| ----------- | -------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | JUnit, Mockito                   | `backend/src/test`, `*Test`    | Money arithmetic, fingerprints, expected outcomes, checks, metrics windows, module boundaries (ArchUnit)                         |
| Integration | JUnit, Testcontainers, real HTTP | `backend/src/test`, `*IT`      | Migrations, constraints, triggers, privileges, concurrency, idempotency, rollback, authorization, simulations, API document      |
| Component   | Vitest, Testing Library          | `frontend/src`, `*.test.ts(x)` | Formatting, session handling, result presentation, forms, accessibility of interactive components                                |
| End to end  | Playwright, axe                  | `frontend/e2e`                 | User journeys on desktop and mobile against the running application, layout, accessibility, headers and limits of the web server |
| Load        | k6                               | `load`                         | Many users paying at the same time, and the state of their books afterwards                                                      |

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

The load test does as well. It creates users and transfers in the database of that application:

```bash
docker compose -f compose.yaml -f compose.load.yaml run --rm load
```

## Where to look first

| Question                                                 | Test                                       |
| -------------------------------------------------------- | ------------------------------------------ |
| Can the same balance be spent twice?                     | `PostingEngineIT`, `LedgerIntegrityIT`     |
| What happens to simultaneous requests with the same key? | `IdempotencyIT`                            |
| Does a crash leave anything behind?                      | `SimulationPaymentsIT`                     |
| What if the answer to a payment gets lost?               | `wallets.spec.ts`, `wallets-page.test.tsx` |
| Can somebody change the ledger with SQL?                 | `LedgerIntegrityIT`                        |
| Can users reach data of others?                          | `WalletsIT`, `LedgerApiIT`                 |
| Would the playground notice a broken LedgerX?            | `BrokenLedgerXIT`                          |

## Results

Measured on 23 December 2026 in a Linux container with 4 CPUs and 16 GB of memory.

| Suite                                            | Result                                     |
| ------------------------------------------------ | ------------------------------------------ |
| Backend, unit tests                              | 347 passed                                 |
| Backend, integration tests against PostgreSQL 18 | 356 passed                                 |
| Frontend, unit and component tests               | 620 passed                                 |
| End to end, desktop and mobile, with axe         | 96 passed, 3 skipped                       |
| Line and branch coverage of the backend (JaCoCo) | 98.7 % and 94.1 %, report in `target/site` |

The three skipped tests run on desktop only: phones have no keyboard to navigate with, and two of the tests go through
all common widths by themselves.

Coverage tells which code was executed, not whether a mistake in it would be noticed. `BrokenLedgerXIT` tests that. It
breaks LedgerX on purpose, for example by removing the row locks, by ignoring idempotency keys or by accepting forged
tokens, and expects the playground to report every one of these defects.

### Load test

A hundred transfers per second between the wallets of 20 demo users. Many of them ask for more than the wallet holds,
and every tenth one is sent twice. The test fails if

- an answer says neither "completed" nor "declined", or a repeated transfer does not get the original answer,
- the books of a user are out of balance afterwards, or money has appeared or disappeared,
- more than 5 % of the transfers take longer than 250 ms, or LedgerX cannot keep up.

| Transfers per second          | Duration | Median | 95 % below | 99 % below | Correct answers |
| ----------------------------- | -------- | ------ | ---------- | ---------- | --------------- |
| 100, the default              | 60 s     | 6 ms   | 9 ms       | 13 ms      | all of 6,602    |
| 400                           | 20 s     | 4 ms   | 9 ms       | 64 ms      | all of 8,802    |
| 1,500 requested, 900 answered | 15 s     | 103 ms | 230 ms     | 299 ms     | all of 13,753   |

The last run asks for more than the machine can do, which k6 shares with LedgerX. It gets slower, but not wrong. The
environment variables `RATE` and `DURATION` choose other values. k6 talks to the backend directly, because nginx limits
what one address can use.

As a counter-check, one balance was raised by Rp1 behind the back of LedgerX in the middle of a run. The test failed:
PostgreSQL refused all further transfers of this wallet, and the reconciliation reported it.

## What is not covered

- Browsers other than Chromium.
- Screen readers. The tests check names, roles, focus and contrast, but not how the pages sound.
- HTTPS. The settings for it exist, but the tests use HTTP on the local machine.
- Several instances of the backend, see [limits of the design](architecture.md#limits-of-the-design).
- Histories with millions of transactions, and hardware that fails.
