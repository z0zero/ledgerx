import createClient from "openapi-fetch";
import type { paths } from "@/lib/api/schema";
import { sessionStore } from "@/lib/api/session-store";
import type { ErrorCode, Problem, Session } from "@/lib/api/types";

/** The API answered, but not with a success. */
export class ApiError extends Error {
  override readonly name = "ApiError";
  readonly problem: Problem;
  readonly headers: Headers;

  constructor(problem: Problem, headers = new Headers()) {
    super(`${problem.code}: ${problem.detail}`);
    this.problem = problem;
    this.headers = headers;
  }

  /** When the server is ready for the next attempt, if it says so. */
  get retryAfterMs() {
    const seconds = Number(this.headers.get("Retry-After"));
    return seconds > 0 ? seconds * 1_000 : undefined;
  }
}

/** Nothing usable came back: no connection, or a proxy that answered in place of the backend. */
export class BackendUnreachableError extends Error {
  override readonly name = "BackendUnreachableError";

  constructor(cause?: unknown) {
    super("The backend did not answer", { cause });
  }
}

export function hasCode(error: unknown, code: ErrorCode) {
  return error instanceof ApiError && error.problem.code === code;
}

/** Whether the backend had plenty of time and still said nothing. */
export function hasTimedOut(error: unknown) {
  const cause = error instanceof BackendUnreachableError && error.cause;
  return cause instanceof DOMException && cause.name === "TimeoutError";
}

/** What to tell the user about a failed request. */
export function describeError(error: unknown): { title: string; detail: string; requestId?: string } {
  if (error instanceof ApiError) {
    const { title, detail, requestId } = error.problem;
    return { title, detail, requestId };
  }
  return error instanceof BackendUnreachableError
    ? {
        title: "LedgerX is not responding",
        detail: "The server could not be reached. It may still be starting.",
      }
    : {
        title: "Something went wrong",
        detail: "The page ran into an unexpected problem. Reload it to continue.",
      };
}

/** As long as the server asks for, otherwise 1, 2, 4 and then 5 seconds. */
export function retryDelay(failures: number, error: unknown) {
  const requested = error instanceof ApiError ? error.retryAfterMs : undefined;
  return requested ?? Math.min(1_000 * 2 ** failures, 5_000);
}

export const api = createClient<paths>({ baseUrl: window.location.origin, fetch: sendAuthorized });

/** The body of a successful answer. All other answers are thrown as {@link ApiError}. */
export async function read<T>(call: Promise<{ data?: T }>) {
  const { data } = await call.catch((error: unknown) => {
    // The body is parsed after the status line looked fine. If it is not JSON, something else has answered.
    throw error instanceof SyntaxError ? new BackendUnreachableError(error) : error;
  });
  if (data === undefined) {
    throw new BackendUnreachableError();
  }
  return data;
}

let refresh: Promise<Session> | undefined;

/** Gets a new access token with the refresh cookie. Everybody who needs one at the same time shares the request. */
export function refreshSession() {
  refresh ??= requestSession().finally(() => {
    refresh = undefined;
  });
  return refresh;
}

async function requestSession() {
  const before = sessionStore.current;
  // Whoever signed in or out in the meantime knows better than this answer.
  const isCurrent = () => sessionStore.current === before;
  try {
    const session = await read(api.POST("/api/v1/auth/refresh", { body: {} }));
    if (isCurrent()) {
      sessionStore.renew(session);
    }
    return session;
  } catch (error) {
    if (hasCode(error, "SESSION_EXPIRED") && isCurrent()) {
      sessionStore.expire();
    }
    throw error;
  }
}

async function sendAuthorized(request: Request) {
  const session = sessionStore.current;
  if (!session || !acceptsToken(request)) {
    return send(request);
  }
  const repetition = request.clone();
  try {
    return await send(withToken(request, session));
  } catch (error) {
    if (!hasCode(error, "UNAUTHENTICATED")) {
      throw error;
    }
    // Another request may have renewed the token while this one was on its way.
    if (sessionStore.current === session) {
      await refreshSession();
    }
    const renewed = sessionStore.current;
    if (renewed?.user.id !== session.user.id) {
      throw error;
    }
    return send(withToken(repetition, renewed));
  }
}

/** The auth endpoints work with the cookie, and nothing outside of the API gets to see the token. */
function acceptsToken(request: Request) {
  const { pathname } = new URL(request.url);
  return pathname.startsWith("/api/v1/") && !pathname.startsWith("/api/v1/auth/");
}

function withToken(request: Request, session: Session) {
  request.headers.set("Authorization", `Bearer ${session.accessToken}`);
  return request;
}

async function send(request: Request) {
  const response = await fetchInTime(request, request.signal).catch((cause: unknown) => {
    throw request.signal.aborted ? cause : new BackendUnreachableError(cause);
  });
  if (response.ok) {
    return response;
  }
  const body: unknown = await response.json().catch(() => undefined);
  throw isProblem(body) ? new ApiError(body, response.headers) : new BackendUnreachableError();
}

/** Longer than the backend normally takes for anything it does. */
const PATIENCE_MS = 30_000;

/**
 * Waits for the whole answer, but not forever. On a connection that has died, nothing would happen for minutes. The request really
 * ends then, because a browser opens only six connections to a server and the dead ones would soon occupy them all.
 */
export async function fetchInTime(input: string | Request, signal: AbortSignal, limit = PATIENCE_MS) {
  const attempt = new AbortController();
  const timer = setTimeout(() => attempt.abort(new DOMException("No answer", "TimeoutError")), limit);
  // What `AbortSignal.any` does. Some browsers that can show everything else do not have it yet.
  const cancel = () => attempt.abort(signal.reason);
  signal.addEventListener("abort", cancel);
  try {
    signal.throwIfAborted();
    const response = await fetch(input, { signal: attempt.signal });
    await response.clone().arrayBuffer();
    return response;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

function isProblem(body: unknown): body is Problem {
  return typeof body === "object" && body !== null && "code" in body && "requestId" in body;
}
