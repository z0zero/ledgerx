# LedgerX

A financial transaction engine and interactive engineering sandbox. Move virtual rupiah between wallets, let 50
transfers compete for the same balance, crash one halfway through, and look at what the ledger recorded.

![A simulation in which one of two competing transfers is declined](docs/uat/desktop/playground-result.png)

LedgerX works with virtual funds only. It is a portfolio project that applies the engineering of payment systems at a
small scale, not a production payment system. It is independent and not affiliated with any company of a similar name.

## Quick start

You need Docker with Compose v2, and the ports 3000 and 8080 must be free.

```bash
docker compose up --build
```

| Address                                     | What it is                                                        |
| ------------------------------------------- | ----------------------------------------------------------------- |
| http://localhost:3000                       | Web application. A demo session with two wallets starts by itself |
| http://localhost:8080/swagger-ui/index.html | API documentation                                                 |
| http://localhost:8080/actuator/health       | Health check                                                      |

The first build downloads its dependencies and takes a few minutes. After that, `docker compose up` is enough. It takes
seconds and needs no internet connection. To remove LedgerX again, including its images and the database:

```bash
docker compose down --volumes --rmi local
```

## Three minutes in the sandbox

1. **Overview.** Press `Run simulation`. Two transfers of Rp80.000 compete for a wallet that holds Rp100.000. One is
   completed, the other one is declined, and no money is lost.
2. **Playground.** Press `Configure` and let 50 requests of Rp10.000 compete for the same Rp100.000. The expected
   outcome, 10 funded and 40 declined, is shown before the run and compared with the observed one afterwards.
3. **Inspect a request.** Open a declined one. `Summary` explains it in plain words, `Request` and `Response` show the
   bodies and the relevant headers as they were really sent and received. The access token is masked.
4. **Break something.** `Failed transaction` crashes a transfer after the money has left the first wallet.
   `Ledger reconciliation` with `Simulated tampering` changes a balance behind the back of the ledger and shows that the
   books give it away.
5. **Ledger and System.** A posted transfer appears with one debit and one credit. A declined one stays in the journal
   without entries, because no money moved. The metrics show what the simulations did to latency and to the connection
   pool.

Nothing in these results is scripted. Simulations send real HTTP requests to the public API, and a run fails when the
observations differ from the prediction.

## What it guarantees

| Guarantee                                                      | How                                                                                 | Where it is proven                     |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------- |
| Balances never become negative                                 | The balance is checked while both accounts are locked. PostgreSQL has the same rule | `PostingEngineIT`, `LedgerIntegrityIT` |
| Every posted transaction is balanced                           | One debit and one credit of the same amount, verified by a trigger at commit        | `LedgerIntegrityIT`                    |
| Declined transfers move nothing                                | They are recorded with the reason and the available balance, but without entries    | `PostingEngineIT`                      |
| The same money is never spent twice                            | Row locks, taken in a fixed order so that opposite transfers do not deadlock        | `PostingEngineIT`                      |
| Requests with the same idempotency key move money at most once | The key is claimed in the transaction that moves the money                          | `IdempotencyIT`                        |
| A crash halfway leaves nothing behind                          | One database transaction per transfer, which is rolled back as a whole              | `SimulationPaymentsIT`                 |
| Users reach only their own data                                | Whatever a request asks for is looked up in the workspace of the caller             | `WalletsIT`, `LedgerApiIT`             |
| The application cannot rewrite history                         | Triggers reject changes, and its database role has no privilege to make them        | `LedgerIntegrityIT`                    |

The reasoning behind these mechanisms and what they cost is written down in the [decision records](docs/adr/README.md).

## Technology

| Part       | Built with                                                                                                       |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| Backend    | Java 21, Spring Boot 4, Spring Security with JWT, Spring Data JPA and Hibernate, Flyway, Actuator and Micrometer |
| Database   | PostgreSQL 18                                                                                                    |
| Frontend   | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query                                              |
| Tests      | JUnit, Mockito, Testcontainers, ArchUnit, Vitest, Playwright, axe, k6                                            |
| Operations | Docker Compose, nginx, GitHub Actions                                                                            |

## Documentation

- [Architecture](docs/architecture.md): modules, sequence diagrams, data model, security, failure handling
- [Decision records](docs/adr/README.md): why it is built this way, and what was rejected
- [API guide](docs/api/README.md) and [OpenAPI document](docs/api/openapi.json)
- [Testing](docs/testing.md): strategy, commands and results
- [Acceptance screenshots](docs/uat/README.md): desktop and mobile

## Development

```
backend/    Spring Boot application, organized by feature
frontend/   React application and end-to-end tests
infra/      Database bootstrap
load/       Load test
docs/       Architecture, decisions, API, testing, screenshots
```

Run the database in Docker and both applications from the command line. This needs Java 21 and Node.js 22.22 or later.
The ports are those of the quick start, so stop LedgerX there first.

```bash
docker compose -f compose.yaml -f compose.dev.yaml up --detach --wait database
```

```bash
cd backend
LEDGERX_SANDBOX_ENABLED=true LEDGERX_COOKIE_SECURE=false \
LEDGERX_DB_PASSWORD=local-sandbox-app LEDGERX_DB_OWNER_PASSWORD=local-sandbox-owner \
./mvnw spring-boot:run
```

```bash
cd frontend
npm ci
npm run dev
```

## Configuration

Compose always runs the sandbox. The few settings that you can change there are listed in [.env.example](.env.example)
and belong into a file named `.env`. A backend that runs on its own is configured with these variables:

| Variable                                                   | Default                    | Meaning                                                                             |
| ---------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------- |
| `LEDGERX_SANDBOX_ENABLED`                                  | `false`, `true` in Compose | Demo access, simulations, fault injection, reset, system metrics, API documentation |
| `LEDGERX_JWT_SECRET`                                       | none                       | Signing key for access tokens, at least 32 bytes. Optional in sandbox mode only     |
| `LEDGERX_COOKIE_SECURE`                                    | `true`, `false` in Compose | Send the session cookie over HTTPS only                                             |
| `LEDGERX_DB_URL`, `LEDGERX_DB_USER`, `LEDGERX_DB_PASSWORD` | local database             | Runtime connection with minimal privileges                                          |
| `LEDGERX_DB_OWNER_USER`, `LEDGERX_DB_OWNER_PASSWORD`       | local database             | Used by Flyway to migrate the schema at startup                                     |

## Scope

LedgerX covers one currency, top-ups from a virtual source and transfers between the wallets of one user. There are no
fees, holds, reversals or connections to banks. What a real system would need beyond that is listed in the
[limits of the design](docs/architecture.md#limits-of-the-design).

## License

[MIT](LICENSE)
