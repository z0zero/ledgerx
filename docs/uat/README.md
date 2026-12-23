# Acceptance screenshots

Taken by a [script](../../frontend/e2e/screenshots/uat.spec.ts) from the running application, with a new demo session
for every test. No picture was edited. Balances, results and metrics come from the backend, except for the
[states](#states) that a healthy LedgerX does not show. The pictures show the final state of the animations.

```bash
docker compose up --build --detach --wait
cd frontend
npm ci
npx playwright install chromium
npm run screenshots
```

Desktop is 1440 × 1024 CSS pixels, mobile is a Pixel 7. Both are captured with two device pixels per CSS pixel. The
end-to-end tests had run shortly before, so most of the traffic on the System page is theirs.

## Overview

|                        | Desktop                                                                                                                | Mobile                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Before the first run   | [<img src="desktop/overview.png" alt="Before the first run, desktop" width="640">](desktop/overview.png)               | [<img src="mobile/overview.png" alt="Before the first run, mobile" width="200">](mobile/overview.png)               |
| After `Run simulation` | [<img src="desktop/overview-result.png" alt="After Run simulation, desktop" width="640">](desktop/overview-result.png) | [<img src="mobile/overview-result.png" alt="After Run simulation, mobile" width="200">](mobile/overview-result.png) |

## Playground

|                                         | Desktop                                                                                                                                                     | Mobile                                                                                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A completed run with the defaults       | [<img src="desktop/playground-result.png" alt="A completed run with the defaults, desktop" width="640">](desktop/playground-result.png)                     | [<img src="mobile/playground-result.png" alt="A completed run with the defaults, mobile" width="200">](mobile/playground-result.png)                        |
| Summary of the declined request         | [<img src="desktop/request-inspector.png" alt="Summary of the declined request, desktop" width="640">](desktop/request-inspector.png)                       | [<img src="mobile/request-inspector.png" alt="Summary of the declined request, mobile" width="200">](mobile/request-inspector.png)                          |
| Response of the same request            | [<img src="desktop/request-inspector-response.png" alt="Response of the same request, desktop" width="640">](desktop/request-inspector-response.png)        | [<img src="mobile/request-inspector-response.png" alt="Response of the same request, mobile" width="200">](mobile/request-inspector-response.png)           |
| 50 requests of Rp10.000, before the run | [<img src="desktop/playground-configuration.png" alt="50 requests of Rp10.000, before the run, desktop" width="640">](desktop/playground-configuration.png) | [<img src="mobile/playground-configuration.png" alt="50 requests of Rp10.000, before the run, mobile" width="200">](mobile/playground-configuration.png)    |
| The expected outcome of the same run    |                                                                                                                                                             | [<img src="mobile/playground-expected-outcome.png" alt="The expected outcome of the same run, mobile" width="200">](mobile/playground-expected-outcome.png) |
| The result                              | [<img src="desktop/playground-50-requests.png" alt="The result, desktop" width="640">](desktop/playground-50-requests.png)                                  | [<img src="mobile/playground-50-requests.png" alt="The result, mobile" width="200">](mobile/playground-50-requests.png)                                     |
| Prediction and observation              | [<img src="desktop/playground-expected-vs-actual.png" alt="Prediction and observation, desktop" width="640">](desktop/playground-expected-vs-actual.png)    | [<img src="mobile/playground-expected-vs-actual.png" alt="Prediction and observation, mobile" width="200">](mobile/playground-expected-vs-actual.png)       |

## More scenarios

|                       | Desktop                                                                                                                                 | Mobile                                                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Duplicate requests    | [<img src="desktop/scenario-duplicates.png" alt="Duplicate requests, desktop" width="640">](desktop/scenario-duplicates.png)            | [<img src="mobile/scenario-duplicates.png" alt="Duplicate requests, mobile" width="200">](mobile/scenario-duplicates.png)            |
| Failed transaction    | [<img src="desktop/scenario-rollback.png" alt="Failed transaction, desktop" width="640">](desktop/scenario-rollback.png)                | [<img src="mobile/scenario-rollback.png" alt="Failed transaction, mobile" width="200">](mobile/scenario-rollback.png)                |
| Unauthorized access   | [<img src="desktop/scenario-unauthorized.png" alt="Unauthorized access, desktop" width="640">](desktop/scenario-unauthorized.png)       | [<img src="mobile/scenario-unauthorized.png" alt="Unauthorized access, mobile" width="200">](mobile/scenario-unauthorized.png)       |
| Ledger reconciliation | [<img src="desktop/scenario-reconciliation.png" alt="Ledger reconciliation, desktop" width="640">](desktop/scenario-reconciliation.png) | [<img src="mobile/scenario-reconciliation.png" alt="Ledger reconciliation, mobile" width="200">](mobile/scenario-reconciliation.png) |

## Wallets

|                             | Desktop                                                                                                                                           | Mobile                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Balances and history        | [<img src="desktop/wallets.png" alt="Balances and history, desktop" width="640">](desktop/wallets.png)                                            | [<img src="mobile/wallets.png" alt="Balances and history, mobile" width="200">](mobile/wallets.png)                                            |
| A transfer that is declined | [<img src="desktop/wallets-transfer-declined.png" alt="A transfer that is declined, desktop" width="640">](desktop/wallets-transfer-declined.png) | [<img src="mobile/wallets-transfer-declined.png" alt="A transfer that is declined, mobile" width="200">](mobile/wallets-transfer-declined.png) |

## Ledger

|                                      | Desktop                                                                                                                 | Mobile                                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Totals and journal of one simulation | [<img src="desktop/ledger.png" alt="Totals and journal of one simulation, desktop" width="640">](desktop/ledger.png)    | [<img src="mobile/ledger.png" alt="Totals of one simulation, mobile" width="200">](mobile/ledger.png)                  |
| The same journal further down        |                                                                                                                         | [<img src="mobile/ledger-journal.png" alt="Journal of one simulation, mobile" width="200">](mobile/ledger-journal.png) |
| One transaction                      | [<img src="desktop/ledger-transaction.png" alt="One transaction, desktop" width="640">](desktop/ledger-transaction.png) | [<img src="mobile/ledger-transaction.png" alt="One transaction, mobile" width="200">](mobile/ledger-transaction.png)   |

## System

|                              | Desktop                                                                                                                              | Mobile                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Health and traffic           | [<img src="desktop/system.png" alt="Health and traffic, desktop" width="640">](desktop/system.png)                                   | [<img src="mobile/system.png" alt="Health and traffic, mobile" width="200">](mobile/system.png)                                   |
| Connections and transactions | [<img src="desktop/system-connections.png" alt="Connections and transactions, desktop" width="640">](desktop/system-connections.png) | [<img src="mobile/system-connections.png" alt="Connections and transactions, mobile" width="200">](mobile/system-connections.png) |

## Accounts

|                | Desktop                                                                                            | Mobile                                                                                          |
| -------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Sign in        | [<img src="desktop/sign-in.png" alt="Sign in, desktop" width="640">](desktop/sign-in.png)          | [<img src="mobile/sign-in.png" alt="Sign in, mobile" width="200">](mobile/sign-in.png)          |
| Create account | [<img src="desktop/register.png" alt="Create account, desktop" width="640">](desktop/register.png) | [<img src="mobile/register.png" alt="Create account, mobile" width="200">](mobile/register.png) |

## States

A healthy application cannot show most of these on demand. The script therefore changes single answers of the backend on
their way to the browser. The last column tells which ones.

|                                                 | Desktop                                                                                                                                                           | Mobile                                                                                                                                                         | How it was made                                             |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Loading                                         | [<img src="desktop/state-loading.png" alt="Loading, desktop" width="640">](desktop/state-loading.png)                                                             | [<img src="mobile/state-loading.png" alt="Loading, mobile" width="200">](mobile/state-loading.png)                                                             | The answer is held back                                     |
| Empty                                           | [<img src="desktop/state-empty.png" alt="Empty, desktop" width="640">](desktop/state-empty.png)                                                                   | [<img src="mobile/state-empty.png" alt="Empty, mobile" width="200">](mobile/state-empty.png)                                                                   | A real search without a result                              |
| Failure                                         | [<img src="desktop/state-error.png" alt="Failure, desktop" width="640">](desktop/state-error.png)                                                                 | [<img src="mobile/state-error.png" alt="Failure, mobile" width="200">](mobile/state-error.png)                                                                 | The answer is replaced by an error                          |
| A transfer whose answer got lost                | [<img src="desktop/state-lost-answer.png" alt="A transfer whose answer got lost, desktop" width="640">](desktop/state-lost-answer.png)                            | [<img src="mobile/state-lost-answer.png" alt="A transfer whose answer got lost, mobile" width="200">](mobile/state-lost-answer.png)                            | The connection breaks after the backend has moved the money |
| The same transfer, tried again                  | [<img src="desktop/state-lost-answer-recovered.png" alt="The same transfer, tried again, desktop" width="640">](desktop/state-lost-answer-recovered.png)          | [<img src="mobile/state-lost-answer-recovered.png" alt="The same transfer, tried again, mobile" width="200">](mobile/state-lost-answer-recovered.png)          | A real answer                                               |
| A ledger that is out of balance                 | [<img src="desktop/state-out-of-balance.png" alt="A ledger that is out of balance, desktop" width="640">](desktop/state-out-of-balance.png)                       | [<img src="mobile/state-out-of-balance.png" alt="A ledger that is out of balance, mobile" width="200">](mobile/state-out-of-balance.png)                       | A difference is added to a real answer                      |
| A simulation that does not match its prediction | [<img src="desktop/state-failed-simulation.png" alt="A simulation that does not match its prediction, desktop" width="640">](desktop/state-failed-simulation.png) | [<img src="mobile/state-failed-simulation.png" alt="A simulation that does not match its prediction, mobile" width="200">](mobile/state-failed-simulation.png) | One balance is changed in a real answer                     |
| A backend that cannot be reached                | [<img src="desktop/state-unavailable.png" alt="A backend that cannot be reached, desktop" width="640">](desktop/state-unavailable.png)                            | [<img src="mobile/state-unavailable.png" alt="A backend that cannot be reached, mobile" width="200">](mobile/state-unavailable.png)                            | Every connection is refused                                 |
