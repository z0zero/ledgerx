import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  api,
  ApiError,
  BackendUnreachableError,
  describeError,
  read,
  refreshSession,
  retryDelay,
} from "@/lib/api/client";
import { sessionStore, type SessionEvent } from "@/lib/api/session-store";
import {
  badGateway,
  heldBack,
  json,
  noConnection,
  problem,
  scriptFetch,
  sessionOf,
  type Reply,
} from "@/test/scripted-fetch";

const ME = "GET /api/v1/me";
const WALLETS = "GET /api/v1/wallets";
const ACTIVITY = "GET /api/v1/activity";
const TRANSFERS = "POST /api/v1/transfers";
const REFRESH = "POST /api/v1/auth/refresh";
const LOGIN = "POST /api/v1/auth/login";

const getMe = () => read(api.GET("/api/v1/me"));
const getWallets = () => read(api.GET("/api/v1/wallets"));
const getActivity = () => read(api.GET("/api/v1/activity"));

const tokenOf = (request: Request | undefined) => request?.headers.get("Authorization");

/** Accepts one token and refuses all others, like the resource server. */
function onlyFor(token: string, reply: Reply): Reply {
  return (request) =>
    tokenOf(request) === `Bearer ${token}` ? reply(request) : problem(401, "UNAUTHENTICATED")(request);
}

let events: SessionEvent[];

beforeEach(() => {
  sessionStore.close();
  events = [];
  return sessionStore.subscribe((event) => events.push(event));
});

afterEach(() => void vi.useRealTimers());

describe("the access token", () => {
  it("is sent to the API", async () => {
    const server = scriptFetch({ [WALLETS]: json({ wallets: [], totalBalance: 0 }) });
    sessionStore.open(sessionOf("ana"));

    await getWallets();

    expect(tokenOf(server.requests[0])).toBe("Bearer token-ana");
  });

  it("is never sent to the auth endpoints", async () => {
    const server = scriptFetch({
      [REFRESH]: json(sessionOf("ana")),
      [LOGIN]: json(sessionOf("ana")),
    });
    sessionStore.open(sessionOf("ana"));

    await refreshSession();
    await api.POST("/api/v1/auth/login", { body: { email: "ana@example.com", password: "correct horse" } });

    expect(server.requests.map(tokenOf)).toEqual([null, null]);
  });
});

describe("failures", () => {
  it("throws what the API says", async () => {
    scriptFetch({
      [WALLETS]: problem(503, "TEMPORARILY_UNAVAILABLE", {
        title: "Temporarily unavailable",
        detail: "Try again in a moment.",
        requestId: "req_abc",
        headers: { "Retry-After": "1" },
      }),
    });

    const error = await getWallets().catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      problem: { status: 503, code: "TEMPORARILY_UNAVAILABLE" },
      retryAfterMs: 1_000,
    });
    expect(describeError(error)).toEqual({
      title: "Temporarily unavailable",
      detail: "Try again in a moment.",
      requestId: "req_abc",
    });
  });

  const brokenBody: Reply = () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"wallets":['));
          controller.error(new TypeError("network error"));
        },
      }),
    );

  it.each<[string, Reply]>([
    ["no connection", noConnection()],
    ["an error page of the proxy", badGateway()],
    ["an error without a problem", json({ message: "Service unavailable" }, { status: 503 })],
    ["a page instead of JSON", () => new Response("<!doctype html>", { status: 200 })],
    ["an empty answer", () => new Response(null, { status: 200, headers: { "Content-Length": "0" } })],
    ["an answer that breaks off", brokenBody],
  ])("treats %s as an unreachable backend", async (_, reply) => {
    scriptFetch({ [WALLETS]: reply });

    const error = await getWallets().catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(BackendUnreachableError);
    expect(error).not.toBeInstanceOf(ApiError);
    expect(describeError(error)).toMatchObject({ title: "LedgerX is not responding" });
  });

  const startOfAnAnswer: Reply = ({ signal }) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"wallets":['));
          signal.addEventListener("abort", () => controller.error(signal.reason));
        },
      }),
    );

  it.each<[string, Reply]>([
    ["an answer that never comes", heldBack(json({ wallets: [], totalBalance: 0 })).reply],
    ["the rest of an answer", startOfAnAnswer],
  ])("stops waiting for %s and ends the request", async (_, reply) => {
    vi.useFakeTimers();
    const server = scriptFetch({ [WALLETS]: reply });
    const outcome = vi.fn();

    void getWallets().catch(outcome);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(outcome).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(outcome).toHaveBeenCalledWith(expect.any(BackendUnreachableError));
    expect(server.requests[0]?.signal.aborted).toBe(true);
  });

  it("does not blame the backend for a cancelled request, and ends it", async () => {
    const server = scriptFetch({ [WALLETS]: heldBack(json({ wallets: [], totalBalance: 0 })).reply });
    const controller = new AbortController();

    const reason = new DOMException("Nobody waits for it any more", "AbortError");
    const call = read(api.GET("/api/v1/wallets", { signal: controller.signal }));
    const outcome = expect(call).rejects.toBe(reason);
    await vi.waitFor(() => expect(server.requests).toHaveLength(1));
    controller.abort(reason);

    await outcome;
    expect(server.requests[0]?.signal.aborted).toBe(true);
  });

  it("does without AbortSignal.any, because some browsers do not have it yet", async () => {
    vi.spyOn(AbortSignal, "any").mockImplementation(() => {
      throw new TypeError("AbortSignal.any is not a function");
    });
    scriptFetch({ [WALLETS]: json({ wallets: [], totalBalance: 0 }) });

    await expect(getWallets()).resolves.toEqual({ wallets: [], totalBalance: 0 });
  });

  it("does not send a request that is cancelled already", async () => {
    const server = scriptFetch({ [WALLETS]: json({ wallets: [], totalBalance: 0 }) });

    await expect(read(api.GET("/api/v1/wallets", { signal: AbortSignal.abort() }))).rejects.toMatchObject({
      name: "AbortError",
    });

    expect(server.requests).toHaveLength(0);
  });

  it("waits as long as the server asks for, otherwise a little longer every time", () => {
    const refused = new ApiError(
      { code: "RATE_LIMITED" } as ApiError["problem"],
      new Headers({ "Retry-After": "30" }),
    );

    expect(retryDelay(0, refused)).toBe(30_000);
    expect([0, 1, 2, 3, 9].map((failures) => retryDelay(failures, new BackendUnreachableError()))).toEqual([
      1_000, 2_000, 4_000, 5_000, 5_000,
    ]);
  });
});

describe("an expired access token", () => {
  const renewed = sessionOf("ana", { token: "fresh" });

  beforeEach(() => {
    sessionStore.open(sessionOf("ana", { token: "stale" }));
  });

  it("is renewed once for all requests that wait for it", async () => {
    const refresh = heldBack(json(renewed));
    const server = scriptFetch({
      [WALLETS]: onlyFor("fresh", json({ wallets: [], totalBalance: 0 })),
      [ACTIVITY]: onlyFor("fresh", json({ items: [] })),
      [ME]: onlyFor("fresh", json(renewed.user)),
      [REFRESH]: refresh.reply,
    });

    const answers = Promise.all([getWallets(), getActivity(), getMe()]);
    await vi.waitFor(() => expect(server.callsOf(REFRESH)).toHaveLength(1));
    refresh.release();

    await expect(answers).resolves.toEqual([{ wallets: [], totalBalance: 0 }, { items: [] }, renewed.user]);
    expect(server.callsOf(REFRESH)).toHaveLength(1);
    expect(server.requests).toHaveLength(7);
    expect(events).toEqual([]);
  });

  it("repeats the request with the same body and idempotency key", async () => {
    const server = scriptFetch({
      [TRANSFERS]: onlyFor("fresh", json({ id: "tx" }, { status: 201 })),
      [REFRESH]: json(renewed),
    });
    const body = { sourceWalletId: "a", destinationWalletId: "b", amount: 80_000, note: null };

    await read(
      api.POST("/api/v1/transfers", { params: { header: { "Idempotency-Key": "key-0001" } }, body }),
    );

    const [first, second] = server.callsOf(TRANSFERS);
    expect(tokenOf(first)).toBe("Bearer stale");
    expect(tokenOf(second)).toBe("Bearer fresh");
    expect(second?.headers.get("Idempotency-Key")).toBe("key-0001");
    await expect(second?.json()).resolves.toEqual(body);
  });

  it("is not renewed again when the fresh token is refused as well", async () => {
    const server = scriptFetch({ [WALLETS]: problem(401, "UNAUTHENTICATED"), [REFRESH]: json(renewed) });

    await expect(getWallets()).rejects.toMatchObject({ problem: { code: "UNAUTHENTICATED" } });

    expect(server.calls).toEqual([WALLETS, REFRESH, WALLETS]);
  });

  it("is not renewed for an answer that arrives after another request has renewed it", async () => {
    const lateRefusal = heldBack(problem(401, "UNAUTHENTICATED"));
    const server = scriptFetch({
      [ACTIVITY]: [lateRefusal.reply, onlyFor("fresh", json({ items: [] }))],
      [WALLETS]: onlyFor("fresh", json({ wallets: [], totalBalance: 0 })),
      [REFRESH]: json(renewed),
    });

    const late = getActivity();
    await getWallets();
    lateRefusal.release();

    await expect(late).resolves.toEqual({ items: [] });
    expect(server.callsOf(REFRESH)).toHaveLength(1);
  });

  it("keeps the session when the refresh fails for another reason", async () => {
    const server = scriptFetch({
      [WALLETS]: onlyFor("fresh", json({ wallets: [], totalBalance: 0 })),
      [REFRESH]: [noConnection(), json(renewed)],
    });

    await expect(getWallets()).rejects.toBeInstanceOf(BackendUnreachableError);
    expect(sessionStore.current?.user.id).toBe("ana");
    expect(events).toEqual([]);

    await expect(getWallets()).resolves.toEqual({ wallets: [], totalBalance: 0 });
    expect(server.callsOf(REFRESH)).toHaveLength(2);
  });

  it.each([
    [403, "ACCESS_DENIED"],
    [401, "INVALID_CREDENTIALS"],
  ] as const)("is the only reason for a refresh, %i %s is not", async (status, code) => {
    const server = scriptFetch({ [WALLETS]: problem(status, code), [REFRESH]: json(renewed) });

    await expect(getWallets()).rejects.toMatchObject({ problem: { code } });

    expect(server.calls).toEqual([WALLETS]);
  });

  it("does not matter to the auth endpoints", async () => {
    const server = scriptFetch({ [LOGIN]: problem(401, "UNAUTHENTICATED"), [REFRESH]: json(renewed) });

    await expect(
      api.POST("/api/v1/auth/login", { body: { email: "ana@example.com", password: "wrong password" } }),
    ).rejects.toBeInstanceOf(ApiError);

    expect(server.calls).toEqual([LOGIN]);
  });

  it("does not matter without a session", async () => {
    sessionStore.close();
    const server = scriptFetch({ [WALLETS]: problem(401, "UNAUTHENTICATED"), [REFRESH]: json(renewed) });

    await expect(getWallets()).rejects.toMatchObject({ problem: { code: "UNAUTHENTICATED" } });

    expect(server.calls).toEqual([WALLETS]);
  });
});

describe("a refresh that finds another situation", () => {
  beforeEach(() => {
    sessionStore.open(sessionOf("ana"));
  });

  it("does not repeat requests for another account", async () => {
    const ben = sessionOf("ben");
    const server = scriptFetch({
      [WALLETS]: onlyFor("token-ben", json({ wallets: [], totalBalance: 0 })),
      [ACTIVITY]: onlyFor("token-ben", json({ items: [] })),
      [REFRESH]: json(ben),
    });

    const answers = await Promise.allSettled([getWallets(), getActivity()]);

    expect(answers.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(server.callsOf(WALLETS)).toHaveLength(1);
    expect(server.callsOf(ACTIVITY)).toHaveLength(1);
    expect(sessionStore.current).toEqual(ben);
    expect(events).toEqual([{ type: "account-changed", user: ben.user }]);
  });

  it("ends an expired session once, however many requests notice", async () => {
    const server = scriptFetch({
      [WALLETS]: problem(401, "UNAUTHENTICATED"),
      [ACTIVITY]: problem(401, "UNAUTHENTICATED"),
      [REFRESH]: problem(401, "SESSION_EXPIRED"),
    });

    const answers = await Promise.allSettled([getWallets(), getActivity()]);

    expect(answers.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(server.callsOf(REFRESH)).toHaveLength(1);
    expect(sessionStore.current).toBeNull();
    expect(events).toEqual([{ type: "expired", user: sessionOf("ana").user }]);
  });

  it.each([
    ["its answer", json(sessionOf("ana", { token: "fresh" }))],
    ["its refusal", problem(401, "SESSION_EXPIRED")],
  ])("ignores %s when somebody signed in in the meantime", async (_, reply) => {
    const refresh = heldBack(reply);
    const server = scriptFetch({ [WALLETS]: problem(401, "UNAUTHENTICATED"), [REFRESH]: refresh.reply });

    const wallets = getWallets();
    await vi.waitFor(() => expect(server.callsOf(REFRESH)).toHaveLength(1));
    const ben = sessionOf("ben");
    sessionStore.open(ben);
    refresh.release();

    await expect(wallets).rejects.toBeInstanceOf(ApiError);
    expect(sessionStore.current).toEqual(ben);
    expect(server.callsOf(WALLETS)).toHaveLength(1);
    expect(events).toEqual([]);
  });

  it("does not bring back a session that was closed in the meantime", async () => {
    const refresh = heldBack(json(sessionOf("ana", { token: "fresh" })));
    const server = scriptFetch({ [WALLETS]: problem(401, "UNAUTHENTICATED"), [REFRESH]: refresh.reply });

    const wallets = getWallets();
    await vi.waitFor(() => expect(server.callsOf(REFRESH)).toHaveLength(1));
    sessionStore.close();
    refresh.release();

    await expect(wallets).rejects.toMatchObject({ problem: { code: "UNAUTHENTICATED" } });
    expect(sessionStore.current).toBeNull();
    expect(server.callsOf(WALLETS)).toHaveLength(1);
  });
});
