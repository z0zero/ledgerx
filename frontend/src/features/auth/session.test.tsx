import { useState } from "react";
import { QueryClientProvider, useQuery, type QueryClient } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/sonner";
import { useSession } from "@/features/auth/session";
import { SessionProvider } from "@/features/auth/session-provider";
import { ApiError } from "@/lib/api/client";
import { walletsQuery } from "@/lib/api/queries";
import { createQueryClient } from "@/lib/api/query-client";
import { sessionStore } from "@/lib/api/session-store";
import {
  badGateway,
  heldBack,
  json,
  noConnection,
  noContent,
  problem,
  scriptFetch,
  sessionOf,
  type Reply,
} from "@/test/scripted-fetch";

const REFRESH = "POST /api/v1/auth/refresh";
const DEMO = "POST /api/v1/auth/demo";
const LOGIN = "POST /api/v1/auth/login";
const REGISTER = "POST /api/v1/auth/register";
const LOGOUT = "POST /api/v1/auth/logout";
const RESET = "POST /api/v1/sandbox/reset";
const WALLETS = "GET /api/v1/wallets";

const demo = sessionOf("demo-1");
const otherDemo = sessionOf("demo-2");
const ayu = sessionOf("ayu", { displayName: "Ayu Lestari", email: "ayu@example.com", kind: "REGISTERED" });

const newVisitor = problem(401, "SESSION_EXPIRED");
const outdatedToken = problem(401, "UNAUTHENTICATED");

const CREDENTIALS = { email: "ayu@example.com", password: "correct horse battery" };
const ACCOUNT = { displayName: "Ayu Lestari", ...CREDENTIALS };

/** Every user has one wallet, which carries the id of the user as its name. */
const ownWallet: Reply = (request) => {
  const user = request.headers.get("Authorization")?.replace("Bearer token-", "") ?? "nobody";
  return Response.json({ wallets: [{ id: user, name: `Wallet of ${user}` }], totalBalance: 0 });
};

const openStartPage = vi.fn<() => Promise<void>>();
let queryClient: QueryClient;

beforeEach(() => {
  openStartPage.mockResolvedValue();
  sessionStorage.clear();
});

afterEach(leave);

function leave() {
  cleanup();
  sessionStore.close();
  toast.dismiss();
}

function visit(options?: { reactStrictMode: boolean }) {
  queryClient = createQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <SessionProvider openStartPage={openStartPage}>
        <App />
      </SessionProvider>
      <Toaster />
    </QueryClientProvider>,
    options,
  );
}

function reload() {
  leave();
  visit();
}

/** The router and the pages, reduced to what the session means for them. */
function App() {
  const session = useSession();
  const [error, setError] = useState<unknown>();
  const button = (label: string, action: () => Promise<void>) => (
    <button onClick={() => void action().catch(setError)}>{label}</button>
  );
  return (
    <>
      <h1>{session.status === "signed-in" ? "Overview" : "Sign in"}</h1>
      {session.status === "signed-in" && <Wallets owner={session.user.displayName} />}
      {session.status === "signed-out" && session.expired && <p>Your session has ended.</p>}
      {error instanceof ApiError && <p role="alert">{error.problem.code}</p>}
      {button("Sign in", () => session.signIn(CREDENTIALS))}
      {button("Create account", () => session.register(ACCOUNT))}
      {session.demoAvailable && button("Continue with a demo session", session.continueAsDemo)}
      {button("Sign out", session.signOut)}
      {button("Reset sandbox", session.resetSandbox)}
    </>
  );
}

function Wallets({ owner }: { owner: string }) {
  const { data, refetch } = useQuery(walletsQuery());
  return (
    <>
      <p>Signed in as {owner}</p>
      <input aria-label="Draft" />
      {data?.wallets.map(({ id, name }) => (
        <p key={id}>{name}</p>
      ))}
      <button onClick={() => void refetch()}>Load again</button>
    </>
  );
}

/** The code of the start page is still on its way when it is opened. */
function delayStartPage() {
  let arrive = () => {};
  openStartPage.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
  return () => arrive();
}

const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const heading = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });

describe("a visit", () => {
  it("goes on with the session of this browser", async () => {
    const server = scriptFetch({ [REFRESH]: json(ayu), [WALLETS]: ownWallet });

    visit();

    expect(await screen.findByText("Wallet of ayu")).toBeVisible();
    expect(screen.getByText("Signed in as Ayu Lestari")).toBeVisible();
    expect(server.calls).toEqual([REFRESH, WALLETS]);
  });

  it("starts a demo session for somebody new", async () => {
    const server = scriptFetch({
      [REFRESH]: newVisitor,
      [DEMO]: json(demo, { status: 201 }),
      [WALLETS]: ownWallet,
    });

    visit();

    expect(await screen.findByText("Wallet of demo-1")).toBeVisible();
    expect(server.calls).toEqual([REFRESH, DEMO, WALLETS]);
  });

  it("creates only one demo user when strict mode starts everything twice", async () => {
    const server = scriptFetch({
      [REFRESH]: newVisitor,
      [DEMO]: [json(demo, { status: 201 }), json(otherDemo, { status: 201 })],
      [WALLETS]: ownWallet,
    });

    visit({ reactStrictMode: true });

    expect(await screen.findByText("Wallet of demo-1")).toBeVisible();
    expect(server.callsOf(DEMO)).toHaveLength(1);
  });

  it("shows no page before it is clear who is there", async () => {
    const refresh = heldBack(json(demo));
    const server = scriptFetch({ [REFRESH]: refresh.reply, [WALLETS]: ownWallet });

    visit();

    expect(await heading("Starting LedgerX")).toBeVisible();
    expect(screen.queryByText(/signed in as/i)).not.toBeInTheDocument();
    expect(server.calls).toEqual([REFRESH]);

    refresh.release();
    expect(await heading("Overview")).toBeVisible();
  });

  it("leads to the sign-in page and hides demo access when the server has no sandbox mode", async () => {
    const server = scriptFetch({ [REFRESH]: newVisitor, [DEMO]: problem(404, "NOT_FOUND") });

    visit();

    expect(await heading("Sign in")).toBeVisible();
    expect(screen.queryByRole("button", { name: /demo/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Your session has ended.")).not.toBeInTheDocument();
    expect(server.calls).toEqual([REFRESH, DEMO]);
  });
});

describe("a visit while the backend cannot help", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1_000));

  it("continues by itself as soon as the backend answers", async () => {
    const server = scriptFetch({
      [REFRESH]: [noConnection(), badGateway(), problem(500, "INTERNAL_ERROR"), json(demo)],
      [WALLETS]: ownWallet,
    });

    visit();
    expect(await heading(/cannot be reached|unavailable/i)).toBeVisible();

    await wait(1);
    await wait(2);
    expect(await heading(/cannot be reached|unavailable/i)).toBeVisible();
    expect(server.callsOf(REFRESH)).toHaveLength(3);

    await wait(4);
    expect(await heading("Overview")).toBeVisible();
    expect(server.calls).toEqual([REFRESH, REFRESH, REFRESH, REFRESH, WALLETS]);
  });

  it("waits as long as the server asks for when too many demo sessions are starting", async () => {
    const server = scriptFetch({
      [REFRESH]: newVisitor,
      [DEMO]: [
        problem(429, "RATE_LIMITED", { headers: { "Retry-After": "40" } }),
        json(demo, { status: 201 }),
      ],
      [WALLETS]: ownWallet,
    });

    visit();
    expect(await heading("Too many visitors right now")).toBeVisible();

    await wait(38);
    expect(server.callsOf(DEMO)).toHaveLength(1);

    await wait(2);
    expect(await heading("Overview")).toBeVisible();
    expect(server.callsOf(DEMO)).toHaveLength(2);
  });

  it("lets people with an account sign in while there is no room for demo sessions", async () => {
    const secondAttempt = heldBack(json(demo, { status: 201 }));
    const server = scriptFetch({
      [REFRESH]: newVisitor,
      [DEMO]: [problem(429, "RATE_LIMITED", { headers: { "Retry-After": "40" } }), secondAttempt.reply],
      [LOGIN]: json(ayu),
      [WALLETS]: ownWallet,
    });
    visit();
    await heading("Too many visitors right now");
    await wait(40);
    expect(server.callsOf(DEMO)).toHaveLength(2);

    await press("Use an account instead");
    expect(await heading("Sign in")).toBeVisible();
    secondAttempt.release();
    await wait(60);
    expect(await heading("Sign in"), "the demo session came too late").toBeVisible();

    await press("Sign in");
    expect(await screen.findByText("Signed in as Ayu Lestari")).toBeVisible();
    expect(server.callsOf(DEMO)).toHaveLength(2);
  });
});

describe("another account in the same browser", () => {
  it("replaces everything that belongs to the previous one", async () => {
    const newWallets = heldBack(ownWallet);
    const server = scriptFetch({
      [REFRESH]: [json(demo), json(ayu)],
      [WALLETS]: [ownWallet, outdatedToken, newWallets.reply],
    });
    visit();
    await screen.findByText("Wallet of demo-1");
    await userEvent.type(screen.getByLabelText("Draft"), "80000");

    await press("Load again");

    expect(await screen.findByText("Signed in as Ayu Lestari")).toBeVisible();
    expect(screen.queryByText("Wallet of demo-1")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Draft")).toHaveValue("");
    expect(openStartPage).toHaveBeenCalledOnce();
    expect(await screen.findByText("Another tab signed in as Ayu Lestari.")).toBeVisible();

    newWallets.release();
    expect(await screen.findByText("Wallet of ayu")).toBeVisible();
    expect(server.calls).toEqual([REFRESH, WALLETS, WALLETS, REFRESH, WALLETS]);
  });

  it("sees no page before the start page is open", async () => {
    const server = scriptFetch({
      [REFRESH]: [json(demo), json(ayu)],
      [WALLETS]: [ownWallet, outdatedToken, ownWallet],
    });
    const startPageArrives = delayStartPage();
    visit();
    await screen.findByText("Wallet of demo-1");

    await press("Load again");

    await waitFor(() => expect(openStartPage).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.queryByText(/^Wallet of/)).not.toBeInTheDocument());
    expect(server.calls).toEqual([REFRESH, WALLETS, WALLETS, REFRESH]);

    startPageArrives();
    expect(await screen.findByText("Wallet of ayu")).toBeVisible();
  });

  it("may be a demo session", async () => {
    scriptFetch({ [REFRESH]: [json(ayu), json(demo)], [WALLETS]: [ownWallet, outdatedToken, ownWallet] });
    visit();
    await screen.findByText("Wallet of ayu");

    await press("Load again");

    expect(await screen.findByText("Wallet of demo-1")).toBeVisible();
    expect(await screen.findByText("Another tab started a demo session.")).toBeVisible();
  });
});

describe("a session that ends during use", () => {
  it("is followed by a new one for demo users", async () => {
    const server = scriptFetch({
      [REFRESH]: [json(demo), newVisitor],
      [DEMO]: json(otherDemo, { status: 201 }),
      [WALLETS]: [ownWallet, outdatedToken, ownWallet],
    });
    visit();
    await screen.findByText("Wallet of demo-1");

    await press("Load again");

    expect(await screen.findByText("Wallet of demo-2")).toBeVisible();
    expect(screen.queryByText("Wallet of demo-1")).not.toBeInTheDocument();
    expect(await screen.findByText("Your demo session has ended")).toBeVisible();
    expect(server.callsOf(DEMO)).toHaveLength(1);
  });

  it("leads registered users to the sign-in page, which can tell them why", async () => {
    const server = scriptFetch({
      [REFRESH]: [json(ayu), newVisitor],
      [WALLETS]: [ownWallet, outdatedToken],
    });
    visit();
    await screen.findByText("Wallet of ayu");

    await press("Load again");

    expect(await heading("Sign in")).toBeVisible();
    expect(screen.getByText("Your session has ended.")).toBeVisible();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
    expect(server.callsOf(DEMO)).toEqual([]);
  });
});

describe("signing in", () => {
  beforeEach(async () => {
    scriptFetch({ [REFRESH]: newVisitor, [DEMO]: json(demo, { status: 201 }), [WALLETS]: ownWallet });
    visit();
    await screen.findByText("Wallet of demo-1");
  });

  it.each([
    ["Sign in", LOGIN, CREDENTIALS, 200],
    ["Create account", REGISTER, ACCOUNT, 201],
  ])("with %s replaces the demo session", async (action, route, input, status) => {
    const server = scriptFetch({ [route]: json(ayu, { status }), [WALLETS]: ownWallet });

    await press(action);

    expect(await screen.findByText("Wallet of ayu")).toBeVisible();
    expect(screen.queryByText("Wallet of demo-1")).not.toBeInTheDocument();
    await expect(server.callsOf(route)[0]?.json()).resolves.toEqual(input);
    expect(openStartPage).toHaveBeenCalledOnce();
  });

  it.each([
    ["Sign in", LOGIN, problem(401, "INVALID_CREDENTIALS"), "INVALID_CREDENTIALS"],
    ["Create account", REGISTER, problem(409, "EMAIL_ALREADY_REGISTERED"), "EMAIL_ALREADY_REGISTERED"],
  ])("with %s hands a refusal to the form and changes nothing", async (action, route, refusal, code) => {
    scriptFetch({ [route]: refusal });

    await press(action);

    expect(await screen.findByRole("alert")).toHaveTextContent(code);
    expect(screen.getByText("Wallet of demo-1")).toBeVisible();
    expect(sessionStore.current).toEqual(demo);
    expect(openStartPage).not.toHaveBeenCalled();
  });

  it("is not needed to go on with the demo session that is already there", async () => {
    const server = scriptFetch();

    await press("Continue with a demo session");

    await waitFor(() => expect(openStartPage).toHaveBeenCalledOnce());
    expect(server.calls).toEqual([]);
    expect(screen.getByText("Wallet of demo-1")).toBeVisible();
  });
});

describe("signing out", () => {
  async function signOutOf(session = demo) {
    const server = scriptFetch({
      [REFRESH]: json(session),
      [WALLETS]: ownWallet,
      [LOGOUT]: noContent(),
    });
    visit();
    await screen.findByText(/^Wallet of/);
    await press("Sign out");
    await heading("Sign in");
    server.on(REFRESH, newVisitor);
    return server;
  }

  it("leaves nothing behind", async () => {
    const server = await signOutOf(ayu);

    expect(server.callsOf(LOGOUT)).toHaveLength(1);
    expect(sessionStore.current).toBeNull();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
    expect(screen.queryByText("Your session has ended.")).not.toBeInTheDocument();
  });

  it("is respected after a reload, until the user chooses a demo session", async () => {
    const server = await signOutOf();

    reload();
    expect(await heading("Sign in")).toBeVisible();
    expect(server.callsOf(DEMO)).toEqual([]);

    server.on(DEMO, json(otherDemo, { status: 201 }));
    await press("Continue with a demo session");
    expect(await screen.findByText("Wallet of demo-2")).toBeVisible();

    reload();
    expect(await screen.findByText("Wallet of demo-2")).toBeVisible();
    expect(server.callsOf(DEMO)).toHaveLength(2);
  });

  it("is respected when the session has just ended by itself", async () => {
    const logout = heldBack(noContent());
    const server = scriptFetch({
      [REFRESH]: [json(demo), newVisitor],
      [WALLETS]: [ownWallet, outdatedToken],
      [LOGOUT]: logout.reply,
    });
    visit();
    await screen.findByText("Wallet of demo-1");

    await press("Sign out");
    await press("Load again");

    expect(await heading("Sign in")).toBeVisible();
    logout.release();
    expect(await heading("Sign in")).toBeVisible();
    expect(server.callsOf(DEMO)).toEqual([]);
  });

  it("does not pretend to have worked when the server did not answer", async () => {
    const server = scriptFetch({
      [REFRESH]: [json(demo), newVisitor],
      [DEMO]: json(otherDemo, { status: 201 }),
      [WALLETS]: ownWallet,
      [LOGOUT]: noConnection(),
    });
    visit();
    await screen.findByText("Wallet of demo-1");

    await press("Sign out");

    expect(await screen.findByText("You are still signed in")).toBeVisible();
    expect(screen.getByText("Wallet of demo-1")).toBeVisible();

    reload();
    expect(await screen.findByText("Wallet of demo-2")).toBeVisible();
    expect(server.callsOf(DEMO)).toHaveLength(1);
  });

  it("tells the form when a new demo session has to wait", async () => {
    const server = await signOutOf();
    server.on(DEMO, problem(429, "RATE_LIMITED"));

    await press("Continue with a demo session");

    expect(await screen.findByRole("alert")).toHaveTextContent("RATE_LIMITED");
    expect(screen.getByRole("button", { name: "Continue with a demo session" })).toBeVisible();
  });

  it("hides demo access once the server turns out to have none", async () => {
    const server = await signOutOf();
    server.on(DEMO, problem(404, "NOT_FOUND"));

    await press("Continue with a demo session");

    await waitFor(() => expect(screen.queryByRole("button", { name: /demo/i })).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(await heading("Sign in")).toBeVisible();
  });
});

describe("a reset", () => {
  it("starts over with new wallets", async () => {
    const newWallets = heldBack(json({ wallets: [{ id: "new", name: "New wallet" }], totalBalance: 0 }));
    scriptFetch({
      [REFRESH]: json(demo),
      [WALLETS]: [ownWallet, newWallets.reply],
      [RESET]: json({ wallets: [], totalBalance: 0 }),
    });
    visit();
    await screen.findByText("Wallet of demo-1");
    await userEvent.type(screen.getByLabelText("Draft"), "80000");

    await press("Reset sandbox");

    await waitFor(() => expect(screen.queryByText("Wallet of demo-1")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Draft")).toHaveValue("");
    expect(await screen.findByText("The sandbox was reset")).toBeVisible();
    expect(openStartPage).toHaveBeenCalledOnce();

    newWallets.release();
    expect(await screen.findByText("New wallet")).toBeVisible();
  });

  it("that is refused changes nothing and tells the caller", async () => {
    scriptFetch({
      [REFRESH]: json(demo),
      [WALLETS]: ownWallet,
      [RESET]: problem(409, "SIMULATION_IN_PROGRESS"),
    });
    visit();
    await screen.findByText("Wallet of demo-1");

    await press("Reset sandbox");

    expect(await screen.findByRole("alert")).toHaveTextContent("SIMULATION_IN_PROGRESS");
    expect(screen.getByText("Wallet of demo-1")).toBeVisible();
    expect(openStartPage).not.toHaveBeenCalled();
  });
});
