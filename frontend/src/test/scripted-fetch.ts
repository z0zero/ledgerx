import { vi } from "vitest";
import type { ErrorCode, Problem, Session, UserProfile } from "@/lib/api/types";

export type Reply = (request: Request) => Response | Promise<Response>;

/**
 * Replaces the server. Every route, for example `GET /api/v1/wallets`, has a list of replies that are used one after
 * the other. The last one stays.
 */
export function scriptFetch(script: Record<string, Reply | Reply[]> = {}) {
  const routes = new Map(Object.entries(script).map(([route, replies]) => [route, [replies].flat()]));
  const requests: Request[] = [];

  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(
      input instanceof Request ? input : new URL(input, window.location.origin),
      init,
    );
    request.signal.throwIfAborted();
    requests.push(request);
    const replies = routes.get(routeOf(request));
    const reply = replies && replies.length > 1 ? replies.shift() : replies?.[0];
    if (!reply) {
      throw new Error(`No reply for ${routeOf(request)}`);
    }
    const cancelled = new Promise<never>((_, reject) => {
      request.signal.addEventListener("abort", () => reject(request.signal.reason as Error));
    });
    // Tests look at the recorded request, so the reply gets its own copy of the body.
    return Promise.race([reply(request.clone()), cancelled]);
  });

  return {
    requests,
    /** Changes what the server says from now on. */
    on(route: string, ...replies: Reply[]) {
      routes.set(route, replies);
    },
    /** The routes that were called, in order. */
    get calls() {
      return requests.map(routeOf);
    },
    callsOf(route: string) {
      return requests.filter((request) => routeOf(request) === route);
    },
  };
}

function routeOf(request: Request) {
  return `${request.method} ${new URL(request.url).pathname}`;
}

export function json(body: unknown, init?: ResponseInit): Reply {
  return () => Response.json(body, init);
}

export function noContent(): Reply {
  return () => new Response(null, { status: 204 });
}

export function problem(
  status: number,
  code: ErrorCode,
  { headers, ...members }: Partial<Problem> & { headers?: Record<string, string> } = {},
): Reply {
  const body: Problem = {
    type: `urn:ledgerx:problem:${code.toLowerCase().replaceAll("_", "-")}`,
    title: "Title from the server",
    status,
    detail: "Detail from the server.",
    instance: "/api/v1",
    code,
    requestId: "req_test00000000",
    ...members,
  };
  return json(body, { status, headers: { "Content-Type": "application/problem+json", ...headers } });
}

/** What the browser reports when nobody listens on the other side. */
export function noConnection(): Reply {
  return () => {
    throw new TypeError("Failed to fetch");
  };
}

/** What nginx answers while the backend is down. */
export function badGateway(): Reply {
  return () =>
    new Response("<html>502 Bad Gateway</html>", { status: 502, headers: { "Content-Type": "text/html" } });
}

/** A reply that the test releases when it is time. */
export function heldBack(reply: Reply) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const held: Reply = async (request) => {
    await released;
    return reply(request);
  };
  return { reply: held, release };
}

export function sessionOf(
  id: string,
  { token = `token-${id}`, ...user }: Partial<UserProfile> & { token?: string } = {},
) {
  return {
    accessToken: token,
    tokenType: "Bearer",
    expiresInSeconds: 600,
    user: { id, displayName: "Demo user", email: null, kind: "DEMO", ...user },
  } satisfies Session;
}
