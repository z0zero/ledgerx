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

Measured on 25 December 2026 on Windows 11 with Docker Desktop. The backend tests ran in a Linux container with Java 21,
the others directly on Windows.

| Suite                                            | Result                                     |
| ------------------------------------------------ | ------------------------------------------ |
| Backend, unit tests                              | 346 passed                                 |
| Backend, integration tests against PostgreSQL 18 | 356 passed                                 |
| Frontend, unit and component tests               | 652 passed                                 |
| End to end, desktop and mobile, with axe         | 109 passed, 4 skipped                      |
| Line and branch coverage of the backend (JaCoCo) | 98.7 % and 94.1 %, report in `target/site` |

The four skipped tests run on desktop only: phones have no keyboard to navigate with, and two of the tests go through
all common widths by themselves.

Coverage tells which code was executed, not whether a mistake in it would be noticed. `BrokenLedgerXIT` tests that. It
breaks LedgerX on purpose, for example by removing the row locks, by ignoring idempotency keys or by accepting forged
tokens, and expects the playground to report every one of these defects.

### Load test

k6 starts a fixed number of iterations per second, whether or not the earlier ones have finished. An iteration sends one
new transfer between the wallets of one of 20 demo users. Every tenth iteration then repeats its request with the same
idempotency key. Many transfers ask for more than the wallet holds, and being declined is a correct answer to them. The
test fails if

- an answer says neither "completed" nor "declined", or a repeated request does not get the original answer,
- the books of a user are out of balance afterwards, or money has appeared or disappeared,
- 5 % of the requests or more take 250 ms or longer,
- k6 has to drop iterations, because all of its 100 virtual users are still waiting for answers.

Measured on 23 December 2026 in a Linux container with 4 CPUs and 16 GB of memory:

| Target iterations per second | Duration | Completed iterations | Dropped iterations | Repeated requests | Answered requests | Median | 95 % below | 99 % below | Result                              |
| ---------------------------- | -------- | -------------------- | ------------------ | ----------------- | ----------------- | ------ | ---------- | ---------- | ----------------------------------- |
| 100, the default             | 60 s     | 6,000                | 0                  | 600               | 6,600             | 5 ms   | 8 ms       | 11 ms      | passed                              |
| 400                          | 20 s     | 8,001                | 0                  | 801               | 8,802             | 4 ms   | 8 ms       | 15 ms      | passed                              |
| 1,500                        | 15 s     | 11,498               | 11,002             | 1,150             | 12,648            | 112 ms | 255 ms     | 319 ms     | failed: latency, dropped iterations |

How to read the table:

- **Completed iterations** are new transfers that got an answer, completed or declined.
- **Dropped iterations** were never started. No request was sent for them.
- **Answered requests** are the new transfers and the repeated requests together. Latency is measured over all of them.
- **Money movements** were not counted. k6 checks that every answer is either "completed" or "declined", but it does not
  record how many were which. There cannot have been more movements than completed iterations, because a declined
  transfer moves nothing, and neither does a repeated request.

The last run asks for more than the machine can do, which k6 shares with LedgerX. It misses the limits for latency and
for dropped iterations. All answers that were given were correct nevertheless, and all books were balanced afterwards.
The environment variables `RATE`, the target iterations per second, and `DURATION` choose other values. k6 talks to the
backend directly, because nginx limits what one address can use.

As a counter-check, one balance was raised by Rp1 behind the back of LedgerX in the middle of a run. The test failed:
PostgreSQL refused all further transfers of this wallet, and the reconciliation reported it.

## What is not covered

- Browsers other than Chromium.
- Screen readers. The tests check names, roles, focus and contrast, but not how the pages sound.
- HTTPS. The settings for it exist, but the tests use HTTP on the local machine.
- Several instances of the backend, see [limits of the design](architecture.md#limits-of-the-design).
- Histories with millions of transactions, and hardware that fails.
