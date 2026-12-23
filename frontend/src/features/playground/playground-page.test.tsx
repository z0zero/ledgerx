import { useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Outlet } from "react-router";
import { RouterProvider } from "react-router/dom";
import { beforeEach, describe, expect, it } from "vitest";
import { DockContext } from "@/components/shell/dock-context";
import { Component as PlaygroundPage } from "@/features/playground/playground-page";
import { fiftyTransfers, previewOf, runOf, scenarioOf } from "@/features/simulation/test-support";
import { createQueryClient } from "@/lib/api/query-client";
import type { SimulationConfig, SimulationRequest, SimulationRun } from "@/lib/api/types";
import { stubMediaQueries } from "@/test/media-queries";
import { heldBack, json, noConnection, problem, scriptFetch, type Reply } from "@/test/scripted-fetch";

const PREVIEW = "POST /api/v1/sandbox/simulations/preview";
const START = "POST /api/v1/sandbox/simulations";

const defaults: SimulationConfig = {
  startingBalance: 100_000,
  amount: 80_000,
  requestCount: 2,
  idempotency: "UNIQUE_KEYS",
  faultStage: null,
  retryAfterFailure: null,
  driftAmount: null,
};

const scenario = scenarioOf({
  id: "CONCURRENT_TRANSFERS",
  title: "Concurrent transfers",
  question: "What happens when two transfers compete for the same balance?",
  defaults,
  limits: {
    startingBalance: { min: 0, max: 1_000_000_000 },
    amount: { min: 1, max: 1_000_000_000 },
    requestCount: { min: 2, max: 50 },
    driftAmount: null,
  },
});

const result = runOf({
  scenario: "CONCURRENT_TRANSFERS",
  config: defaults,
  requests: [
    { outcome: "COMPLETED", amount: 80_000, startedMs: 0, durationMs: 40, decidedMs: 20 },
    { outcome: "DECLINED", amount: 80_000, startedMs: 1, durationMs: 45, decidedMs: 30 },
  ],
});

/** Answers with a plan for whatever was asked. */
const plan: Reply = async (request) => {
  const { config } = (await request.json()) as SimulationRequest;
  const lanes = [
    {
      direction: "SOURCE_TO_DESTINATION" as const,
      count: config.requestCount ?? 2,
      amount: config.amount ?? null,
    },
  ];
  return Response.json(
    previewOf({ scenario: "CONCURRENT_TRANSFERS", config: { ...defaults, ...config }, lanes }),
  );
};

function open(address: string, script: Record<string, Reply | Reply[]> = {}) {
  const server = scriptFetch({
    "GET /api/v1/sandbox/scenarios": json({ scenarios: [scenario] }),
    [PREVIEW]: plan,
    ...script,
  });
  const router = createMemoryRouter(
    [{ Component: Shell, children: [{ path: "/playground", Component: PlaygroundPage }] }],
    { initialEntries: [address] },
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { server, address: () => router.state.location.search };
}

/** With room for a panel next to the page. */
function Shell() {
  const [dock, setDock] = useState<HTMLElement | null>(null);
  return (
    <DockContext value={dock}>
      <Outlet />
      <div ref={setDock} />
    </DockContext>
  );
}

const openRun = (run: SimulationRun, script: Record<string, Reply | Reply[]> = {}, search = "") =>
  open(`/playground?run=${run.id}${search}`, {
    [`GET /api/v1/sandbox/simulations/${run.id}`]: json(run),
    ...script,
  });

const button = (name: string) => screen.findByRole("button", { name });
const heading = (name: string) => screen.findByRole("heading", { name });
const amount = () => screen.findByRole("textbox", { name: "Amount per request" });
const sent = async (request: Request | undefined) => (await request?.json()) as SimulationRequest;

beforeEach(() => {
  // Without motion a result is complete as soon as it is there.
  stubMediaQueries("(width >= 75rem)", "(prefers-reduced-motion: reduce)");
});

describe("a configuration that cannot be sent", () => {
  it("is explained at the input, while the last valid plan stays and is marked", async () => {
    const { server } = open("/playground");
    await userEvent.click(await button("Configure"));
    await userEvent.clear(await amount());
    const planned = server.callsOf(PREVIEW).length;
    const panel = within(screen.getByRole("complementary", { name: "Configure" }));
    await userEvent.click(panel.getByRole("button", { name: "Run simulation" }));

    expect(await amount()).toHaveAccessibleDescription("Enter an amount between Rp1 and Rp1.000.000.000.");
    expect(await amount()).toHaveFocus();
    expect(screen.getByText("Last valid configuration")).toBeVisible();
    expect(screen.getByText("2 requests × Rp80.000")).toBeInTheDocument();
    expect(server.callsOf(START)).toHaveLength(0);
    expect(server.callsOf(PREVIEW)).toHaveLength(planned);

    await userEvent.type(await amount(), "10000");
    expect(await amount()).toBeValid();
    expect(await screen.findByText("2 requests × Rp10.000")).toBeInTheDocument();
    expect(screen.queryByText("Last valid configuration")).not.toBeInTheDocument();
  });

  it("gets the message of the server at the input that it is about", async () => {
    const { server } = open("/playground");
    await userEvent.click(await button("Configure"));
    await screen.findByText("2 requests × Rp80.000");
    const errors = [{ field: "config.amount", message: "Must not be more than Rp85.000." }];
    server.on(PREVIEW, problem(400, "VALIDATION_FAILED", { errors }));
    await userEvent.type(await amount(), "0");

    await waitFor(async () =>
      expect(await amount()).toHaveAccessibleDescription("Must not be more than Rp85.000."),
    );
    expect(screen.getByText("Last valid configuration")).toBeVisible();
    expect(screen.queryByText("Detail from the server.")).not.toBeInTheDocument();
  });

  it("opens the panel when the server refuses to run it", async () => {
    const errors = [{ field: "config.requestCount", message: "Must not be more than 40." }];
    open("/playground", { [START]: problem(400, "VALIDATION_FAILED", { errors }) });
    await userEvent.click(await button("Run simulation"));

    const input = await screen.findByRole("spinbutton", { name: "Concurrent requests" });
    expect(input).toHaveAccessibleDescription(/Must not be more than 40\./);
    expect(await heading("Transfer preview")).toBeVisible();
  });
});

describe("a run", () => {
  it("shows nothing about its outcome and cannot be started twice", async () => {
    const { reply, release } = heldBack(json(result));
    const { server, address } = open("/playground", { [START]: reply });
    await userEvent.click(await button("Run simulation"));
    await userEvent.click(await button("Run simulation"));
    await userEvent.click(await button("Configure"));

    expect(await heading("Simulation running")).toBeVisible();
    expect(screen.getByRole("list", { name: "Requests in progress" })).toBeVisible();
    expect(screen.queryByText(/declined|completed/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(server.callsOf(START)).toHaveLength(1);

    release();
    expect(await heading("Double spending prevented")).toBeVisible();
    expect(address()).toBe(`?scenario=concurrent-transfers&run=${result.id}`);
  });

  it("is replayed before the page tells how it ended", async () => {
    stubMediaQueries("(width >= 75rem)");
    const { address } = open("/playground", { [START]: json(result) });
    await userEvent.click(await button("Run simulation"));
    await waitFor(() => expect(address()).toContain(result.id));

    expect(await heading("Simulation running")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Expected outcome" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Request details" })).not.toBeInTheDocument();
    expect(await button("Run simulation")).toHaveAttribute("aria-disabled", "true");

    const details = await screen.findByRole("heading", { name: "Request details" }, { timeout: 3_000 });
    expect(details).toBeVisible();
    expect(await heading("Double spending prevented")).toBeVisible();
    expect(await button("Run again")).not.toHaveAttribute("aria-disabled");
  });

  it("that is refused leaves the plan and can be tried again", async () => {
    open("/playground", { [START]: [problem(409, "SIMULATION_IN_PROGRESS"), json(result)] });
    await userEvent.click(await button("Run simulation"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Detail from the server.");
    expect(await heading("Transfer preview")).toBeVisible();

    await userEvent.click(await button("Try again"));
    expect(await heading("Double spending prevented")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("repeats exactly the configuration of the result", async () => {
    const run = { ...result, config: { ...defaults, amount: 60_000, requestCount: 3 } };
    const { server } = openRun(run, { [START]: noConnection() });
    await userEvent.click(await button("Run again"));

    // Without an answer the result comes back.
    expect(await screen.findByRole("alert")).toHaveTextContent("LedgerX is not responding");
    expect(await heading("Double spending prevented")).toBeVisible();
    expect(await sent(server.callsOf(START)[0])).toEqual({
      scenario: "CONCURRENT_TRANSFERS",
      config: { startingBalance: 100_000, amount: 60_000, requestCount: 3 },
    });
  });

  it("that is still going on is watched until it ends", async () => {
    const running = runOf({ ...result, requests: [], status: "RUNNING" });
    openRun(result, {
      [`GET /api/v1/sandbox/simulations/${result.id}`]: [json(running), json(result)],
    });
    expect(await heading("Simulation running")).toBeVisible();
    expect(await button("Run again")).toHaveAttribute("aria-disabled", "true");
    const headline = await screen.findByRole(
      "heading",
      { name: "Double spending prevented" },
      { timeout: 3000 },
    );
    expect(headline).toBeVisible();
  });

  it("that was interrupted claims nothing and can be started again", async () => {
    const { server } = openRun(runOf({ ...result, requests: [], status: "INTERRUPTED" }), {
      [START]: json(result),
    });
    expect(await screen.findByText("This run was interrupted before it finished.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Request details" })).not.toBeInTheDocument();
    expect(screen.queryByText("Ledger balanced")).not.toBeInTheDocument();
    await userEvent.click(await button("Run again"));
    expect(server.callsOf(START)).toHaveLength(1);
  });
});

describe("the address", () => {
  it("loses a run that does not exist and keeps the scenario", async () => {
    const run = `GET /api/v1/sandbox/simulations/${result.id}`;
    const { address } = open(`/playground?scenario=concurrent-transfers&run=${result.id}&request=1`, {
      [run]: problem(404, "SIMULATION_NOT_FOUND"),
    });
    expect(await heading("Transfer preview")).toBeVisible();
    expect(address()).toBe("?scenario=concurrent-transfers");
  });

  it("loses the run with the first change of its configuration, without disturbing the input", async () => {
    const { address } = openRun(result);
    await userEvent.click(await button("Configure"));
    await userEvent.type(await amount(), "1", { initialSelectionStart: 1, initialSelectionEnd: 1 });

    expect(address()).toBe("?scenario=concurrent-transfers");
    expect(await heading("Transfer preview")).toBeVisible();
    expect(await amount()).toHaveFocus();
    expect(await amount()).toHaveValue("810.000");
  });

  it("opens the details of a request, however far down it is", async () => {
    openRun(fiftyTransfers(), {}, "&request=17");
    expect(await screen.findByRole("complementary", { name: "Request 17" })).toBeVisible();
    expect(await screen.findByRole("button", { name: "Request 17", expanded: true })).toBeVisible();
  });
});

it("does not claim to know what became of a request without an answer", async () => {
  const run = runOf({
    scenario: "CONCURRENT_TRANSFERS",
    status: "FAILED",
    requests: [
      { outcome: "COMPLETED", amount: 80_000, startedMs: 0, durationMs: 40, decidedMs: 20 },
      { outcome: "ERROR", amount: 80_000, startedMs: 1, durationMs: 5_000 },
    ],
  });
  openRun(run, {}, "&request=2");
  const inspector = within(await screen.findByRole("complementary", { name: "Request B" }));

  expect(inspector.getByText("The outcome of this request is unknown.")).toBeVisible();
  expect(inspector.getAllByText("Unknown")).toHaveLength(2);
  expect(inspector.getByText("No answer")).toBeVisible();

  await userEvent.click(inspector.getByRole("tab", { name: "Response" }));
  expect(inspector.getByText("No answer was received.")).toBeVisible();
});
