import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it } from "vitest";
import { FeaturedSimulation } from "@/features/overview/featured-simulation";
import { previewOf, runOf, scenarioOf } from "@/features/simulation/test-support";
import { createQueryClient } from "@/lib/api/query-client";
import { stubMediaQueries } from "@/test/media-queries";
import { heldBack, json, problem, scriptFetch, type Reply } from "@/test/scripted-fetch";

const PREVIEW = "POST /api/v1/sandbox/simulations/preview";
const START = "POST /api/v1/sandbox/simulations";

const scenario = scenarioOf({
  id: "CONCURRENT_TRANSFERS",
  title: "Concurrent transfers",
  question: "What happens when two transfers compete for the same balance?",
});

const plan = json(
  previewOf({
    scenario: "CONCURRENT_TRANSFERS",
    lanes: [{ direction: "SOURCE_TO_DESTINATION", count: 2, amount: 80_000 }],
  }),
);

const result = runOf({
  scenario: "CONCURRENT_TRANSFERS",
  requests: [
    { outcome: "COMPLETED", amount: 80_000, startedMs: 0, durationMs: 40, decidedMs: 20 },
    { outcome: "DECLINED", amount: 80_000, startedMs: 1, durationMs: 45, decidedMs: 30 },
  ],
});

function open(script: Record<string, Reply | Reply[]>) {
  scriptFetch({
    "GET /api/v1/sandbox/scenarios": json({ scenarios: [scenario] }),
    [PREVIEW]: plan,
    ...script,
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <FeaturedSimulation />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const button = (name: string) => screen.findByRole("button", { name });
const heading = (name: string) => screen.findByRole("heading", { name });

beforeEach(() => {
  // Without motion a result is complete as soon as it is there.
  stubMediaQueries("(prefers-reduced-motion: reduce)");
});

it("does not let a result look like the one of the run that is going on", async () => {
  const { reply, release } = heldBack(problem(409, "SIMULATION_IN_PROGRESS"));
  open({ [START]: [json(result), reply] });
  await userEvent.click(await button("Run simulation"));
  expect(await heading("Double spending prevented")).toBeVisible();
  expect(screen.getByText("The balance covered only 1 of 2.")).toBeVisible();

  await userEvent.click(await button("Run again"));
  expect(await heading("Simulation running")).toBeVisible();
  expect(screen.queryByText(/declined/)).not.toBeInTheDocument();
  expect(screen.queryByText("Rp20.000")).not.toBeInTheDocument();
  expect(screen.getByText("Ledger balanced")).not.toBeVisible();

  // Nothing was run, so the result is still the latest one.
  release();
  expect(await screen.findByRole("alert")).toHaveTextContent("Detail from the server.");
  expect(await heading("Double spending prevented")).toBeVisible();
  expect(screen.getByRole("link", { name: /Open in Playground/ })).toHaveAttribute(
    "href",
    `/playground?scenario=concurrent-transfers&run=${result.id}`,
  );
});

it("shows how a run went before it tells what that means", async () => {
  stubMediaQueries();
  open({ [START]: json(result) });
  await userEvent.click(await button("Run simulation"));
  expect(await heading("Simulation running")).toBeVisible();
  expect(screen.getByText("Ledger balanced")).not.toBeVisible();

  const conclusion = await screen.findByRole(
    "heading",
    { name: "Double spending prevented" },
    { timeout: 3_000 },
  );
  expect(conclusion).toBeVisible();
  expect(screen.getByText("Rp20.000")).toBeVisible();
  expect(screen.getByText("Ledger balanced")).toBeVisible();
});

it("tries again when the plan could not be loaded", async () => {
  open({ [PREVIEW]: [problem(400, "VALIDATION_FAILED"), plan] });
  await userEvent.click(await button("Try again"));
  expect(await heading("Concurrent transfers")).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
