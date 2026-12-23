# API guide

The API is documented with OpenAPI. The running application serves the document and an interactive version of it.

| Address                                     | What it is                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------------- |
| http://localhost:8080/swagger-ui/index.html | Swagger UI. The web application links to it as `API docs`                        |
| http://localhost:8080/v3/api-docs           | OpenAPI document of the running application                                      |
| [openapi.json](openapi.json)                | Copy of that document, from which the types of the web application are generated |

A test compares the copy with the application, and real answers with what the document promises. Both endpoints exist in
sandbox mode only.

## Try it out in Swagger UI

1. If LedgerX is open in the same browser, open `POST /api/v1/auth/refresh`, press `Try it out` and `Execute`. You get a
   token for the wallets that you see there. Otherwise use `POST /api/v1/auth/demo`. It opens a new workspace with two
   wallets, and the browser leaves the one it had.
2. Copy the `accessToken` of the response, press `Authorize` and paste it.
3. Call any other operation.

Access tokens are valid for ten minutes. The web application renews its token with the session cookie. In Swagger UI,
call `POST /api/v1/auth/refresh` for a new one.

## Try it out with curl

The examples need `curl` and `jq`. They build on each other.

Start a demo session and look at the wallets:

```bash
API=http://localhost:8080/api/v1
TOKEN=$(curl -s "$API/auth/demo" -H 'Content-Type: application/json' -d '{}' | jq -r .accessToken)
curl -s "$API/wallets" -H "Authorization: Bearer $TOKEN" | jq
```

Transfer Rp25.000 from Wallet A to Wallet B:

```bash
WALLET_A=$(curl -s "$API/wallets" -H "Authorization: Bearer $TOKEN" | jq -r '.wallets[0].id')
WALLET_B=$(curl -s "$API/wallets" -H "Authorization: Bearer $TOKEN" | jq -r '.wallets[1].id')
TRANSFER="{\"sourceWalletId\":\"$WALLET_A\",\"destinationWalletId\":\"$WALLET_B\",\"amount\":25000,\"note\":\"Lunch\"}"
curl -si "$API/transfers" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: transfer-0001' -d "$TRANSFER"
```

Send exactly the same request again. The answer is the same, `Idempotency-Replayed: true` marks it as a repetition, and
no money moves:

```bash
curl -si "$API/transfers" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: transfer-0001' -d "$TRANSFER"
```

Try to transfer more than there is. The answer is 422 with the amount that was available:

```bash
curl -s "$API/transfers" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: transfer-0002' -d "${TRANSFER/25000/900000}" | jq
```

Let 50 transfers of Rp10.000 compete for Rp100.000 and compare the prediction with the result:

```bash
curl -s "$API/sandbox/simulations" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"scenario":"CONCURRENT_TRANSFERS","config":{"startingBalance":100000,"amount":10000,"requestCount":50}}' |
  jq '{status, checks: [.checks[] | {label, expected, actual, passed}]}'
```

Recompute every balance from the ledger entries:

```bash
curl -s "$API/ledger/reconciliation" -H "Authorization: Bearer $TOKEN" | jq
```

## Conventions

**Money** is a whole number of rupiah in JSON: `25000` is Rp25.000. Fractions are refused, not rounded.

**Idempotency.** Every top-up and every transfer needs an `Idempotency-Key` with 8 to 80 characters, chosen by the
client.

| The same key arrives again               | Answer                                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| with the same request                    | The original answer with `Idempotency-Replayed: true`. This includes declined transfers |
| with another request                     | 422 `IDEMPOTENCY_KEY_REUSED`, and nothing moves                                         |
| while the first request is still running | The second one waits for it and then repeats its answer                                 |

Keys belong to one workspace. After an error with status 500 or 503, send the request again with the same key. Usually
nothing has happened and the request is carried out now. If only the answer was lost, the original answer comes back.

**Errors** are `application/problem+json` documents as defined by RFC 9457. `code` identifies the problem and does not
change, `detail` explains it to a person and may.

```json
{
  "type": "urn:ledgerx:problem:insufficient-funds",
  "title": "Insufficient funds",
  "status": 422,
  "detail": "Only Rp75.000 was available for this Rp900.000 transfer.",
  "instance": "/api/v1/transfers",
  "code": "INSUFFICIENT_FUNDS",
  "requestId": "req_4f1c9a2b7d3e",
  "transactionId": "019b4a4e-0c39-7a34-8d1c-5a86d5a1f7c2",
  "requested": 900000,
  "available": 75000
}
```

**Lists** that can grow have pages: `page` starts at 0, `size` is 20 unless you ask for something else, and the answer
contains `totalItems`. The newest item comes first. If something new arrives while you are reading, items move back, and
the next page repeats what you have already seen.

**Request ids.** Every answer has an `X-Request-Id`. The same id is in the log and in the ledger transaction that the
request created, and the ledger can be searched for it. Exceptions are answers that do not come from LedgerX but from
the web server around it. They have no id and are HTML documents:

- 400, 414 and 501 for requests that are not valid HTTP, have an encoded slash in the path or an address of more than 8
  KB.
- 413, 502 and 504 on port 3000 for bodies of more than 64 KB, and while the backend is down or does not answer.

**Other people's data.** A wallet, transaction or simulation that belongs to somebody else answers 404, exactly like one
that does not exist.

## Error codes

| Status | Code                       | Meaning                                                                                                                   |
| ------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_FAILED`        | A field, a parameter or a header is invalid. `errors` names each of them                                                  |
| 400    | `MALFORMED_REQUEST`        | The body is missing, too large or not valid JSON, has unknown or repeated fields, or the address is not encoded correctly |
| 400    | `IDEMPOTENCY_KEY_REQUIRED` | A top-up or a transfer came without an `Idempotency-Key`                                                                  |
| 400    | `SAME_WALLET_TRANSFER`     | Source and destination are the same wallet                                                                                |
| 401    | `UNAUTHENTICATED`          | The access token is missing, expired or invalid                                                                           |
| 401    | `INVALID_CREDENTIALS`      | The email address or the password is not correct                                                                          |
| 401    | `SESSION_EXPIRED`          | The session behind the cookie has ended or never existed                                                                  |
| 403    | `ACCESS_DENIED`            | The token is valid but does not allow this operation                                                                      |
| 404    | `NOT_FOUND`                | There is nothing at this address                                                                                          |
| 404    | `WALLET_NOT_FOUND`         | You have no such wallet                                                                                                   |
| 404    | `TRANSACTION_NOT_FOUND`    | You have no such transaction                                                                                              |
| 404    | `SIMULATION_NOT_FOUND`     | You have no such simulation                                                                                               |
| 405    | `METHOD_NOT_ALLOWED`       | The address exists, but not for this method                                                                               |
| 406    | `NOT_ACCEPTABLE`           | The client accepts no format that the API can produce                                                                     |
| 415    | `UNSUPPORTED_MEDIA_TYPE`   | The body is not JSON                                                                                                      |
| 409    | `EMAIL_ALREADY_REGISTERED` | An account with this address exists                                                                                       |
| 409    | `WALLET_NAME_TAKEN`        | You already have a wallet with this name, ignoring case                                                                   |
| 409    | `WALLET_LIMIT_REACHED`     | The workspace has as many wallets as it can have                                                                          |
| 409    | `SIMULATION_IN_PROGRESS`   | Your previous simulation or reset is still running                                                                        |
| 409    | `SIMULATION_WALLET`        | Only the simulation that owns this wallet can move its money                                                              |
| 422    | `INSUFFICIENT_FUNDS`       | The transfer was declined and recorded. Contains `requested`, `available` and `transactionId`                             |
| 422    | `BALANCE_LIMIT_EXCEEDED`   | A balance would exceed the highest supported amount                                                                       |
| 422    | `IDEMPOTENCY_KEY_REUSED`   | The key belongs to a request with another content                                                                         |
| 429    | `RATE_LIMITED`             | Too many sign-ins or demo sessions, or on port 3000 too many requests from one address. See `Retry-After`                 |
| 429    | `SANDBOX_BUSY`             | Too many simulations are running at the same time. See `Retry-After`                                                      |
| 500    | `INJECTED_FAULT`           | A simulation asked for this failure. Everything was rolled back                                                           |
| 500    | `INTERNAL_ERROR`           | Something unexpected. The log has the details under the `requestId`                                                       |
| 503    | `TEMPORARILY_UNAVAILABLE`  | The database is busy, cannot be reached or was lost. Repeat the request with the same key                                 |

Answers with status 429 and 503 have a `Retry-After` header with the number of seconds to wait.
