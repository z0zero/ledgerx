# 8. Short-lived access tokens and a revocable session cookie

Status: accepted, December 2026

## Context

The API should be usable from the web application, from Swagger UI and from scripts. A session has to survive a page
reload, and signing out has to mean something.

## Decision

- **Access token**: a signed JWT that is valid for 10 minutes and carries the user id and scopes. The web application
  keeps it in memory only.
- **Session**: 32 random bytes in a cookie that scripts cannot read (`HttpOnly`), that is never sent from other sites
  (`SameSite=Strict`) and only to the auth endpoints (`Path=/api/v1/auth`). The database stores its SHA-256 hash. A
  session ends after 7 days or when the user signs out.
- After a reload the web application exchanges the cookie for a new access token.
- API requests authenticate with the bearer token only. Browsers never attach it on their own, so cross-site request
  forgery is not possible there. The auth endpoints accept only JSON bodies, which other sites cannot send without a
  preflight request that LedgerX does not allow.

## Consequences

- Script injection could use the token of an open page, but cannot steal the long-lived session.
- An access token stays valid until it expires, up to 11 minutes after signing out including clock tolerance. Checking
  every request against the database would close that gap at the price of a query per request.
- The session cookie is not rotated on every use. Rotation detects stolen cookies, but causes races between several open
  tabs. That trade-off fits a sandbox and should be revisited for real money.
- Browsers share cookies between all ports of a host. Another application on the same host could replace the session
  cookie and sign the visitor in to a different account, so LedgerX should have a host name of its own.
- Registration reveals whether an address already has an account. Avoiding that needs email verification, which the
  sandbox does not have.

## Alternatives considered

- **Server-side sessions only**: simple for the browser, awkward for API clients and Swagger UI.
- **Long-lived JWT in local storage**: readable by any script and impossible to revoke.
