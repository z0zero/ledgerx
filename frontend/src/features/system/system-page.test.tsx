import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { metricsOf, quietMetrics } from "@/features/system/metrics-fixture";
import { Component } from "@/features/system/system-page";
import { createQueryClient } from "@/lib/api/query-client";
import { stubMediaQueries } from "@/test/media-queries";
import { json, scriptFetch, type Reply } from "@/test/scripted-fetch";

const METRICS = "GET /api/v1/system/metrics";

const unreachable: Reply = () => Promise.reject(new TypeError("Failed to fetch"));
const silent: Reply = () => new Promise(() => undefined);

function renderSystem() {
  const router = createMemoryRouter([{ path: "/", Component }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

/** The value next to a label, with everything that explains it. */
function valueOf(label: string) {
  const value = screen.getByText(label, { selector: "dt" }).nextElementSibling;
  return value?.textContent;
}

async function pass(milliseconds: number) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

const poll = () => pass(5_000);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  stubMediaQueries();
});

afterEach(() => {
  vi.useRealTimers();
});

it("says why there are no response times", async () => {
  scriptFetch({ [METRICS]: json(quietMetrics()) });
  renderSystem();

  expect(
    await screen.findByText("No requests in the last 5 minutes, so there is nothing to measure."),
  ).toBeVisible();
  expect(screen.getAllByText("Not measured")).toHaveLength(3);
  expect(valueOf("Server errors")).toBe("0%no requests");
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
});

it("counts every connection in the bar once", async () => {
  scriptFetch({ [METRICS]: json(metricsOf()) });
  renderSystem();

  const bar = await screen.findByRole("img", { name: "In use: 2, Ready: 6, Not opened: 12" });
  expect(bar.childElementCount).toBe(20);
});

describe("a server that is gone", () => {
  it("leaves the last numbers on the screen and says from when they are", async () => {
    scriptFetch({ [METRICS]: [json(metricsOf()), unreachable, json(metricsOf())] });
    renderSystem();
    expect(await screen.findByText("Updated at 09:04:58")).toBeVisible();
    expect(valueOf("API")).toBe("Onlinefor 34 min");

    await poll();
    expect(within(screen.getByRole("status")).getByText(/These numbers are from 09:04:58\.$/)).toBeVisible();
    expect(valueOf("API")).toBe("Offline");
    expect(valueOf("Database")).toBe("Unknown");
    expect(valueOf("Posted")).toMatch(/^1.133$/);

    await poll();
    expect(screen.getByText("Updated at 09:04:58")).toBeVisible();
    expect(valueOf("API")).toBe("Onlinefor 34 min");
  });

  it("counts as offline when it accepts requests but never answers", async () => {
    scriptFetch({ [METRICS]: [json(metricsOf()), silent] });
    renderSystem();
    await screen.findByText("Updated at 09:04:58");

    await poll();
    await pass(9_000);
    expect(valueOf("API")).toBe("Onlinefor 34 min");

    await pass(2_000);
    expect(valueOf("API")).toBe("Offline");
    expect(screen.getByText(/These numbers are from 09:04:58\.$/)).toBeVisible();
  });

  it("keeps one message in place until the first numbers arrive", async () => {
    scriptFetch({ [METRICS]: [unreachable, unreachable, json(metricsOf())] });
    renderSystem();
    const message = await screen.findByRole("alert");
    expect(message).toHaveTextContent("LedgerX is not responding");

    await poll();
    expect(screen.getByRole("alert")).toBe(message);

    await poll();
    expect(await screen.findByText("Updated at 09:04:58")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows that it tries again when somebody asks for it", async () => {
    scriptFetch({ [METRICS]: [unreachable, silent] });
    renderSystem();
    const user = userEvent.setup({ advanceTimers: (delay) => vi.advanceTimersByTimeAsync(delay) });
    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Traffic" })).toBeVisible();
  });
});

it("reads the bars with the keyboard and stays at the same time when they move on", async () => {
  const { traffic } = metricsOf();
  const newest = { at: new Date(2026, 11, 23, 9, 5, 0).toISOString(), requests: 1, serverErrors: 0 };
  const later = metricsOf({ traffic: { ...traffic, series: [...traffic.series.slice(1), newest] } });
  scriptFetch({ [METRICS]: [json(metricsOf()), json(later)] });
  renderSystem();
  const user = userEvent.setup({ advanceTimers: (delay) => vi.advanceTimersByTimeAsync(delay) });
  const chart = await screen.findByRole("slider", { name: "Requests over time" });
  expect(screen.getByText("Peak: 12 requests in 5 s")).toBeVisible();
  expect(screen.getByText("09:00:00")).toBeVisible();

  act(() => chart.focus());
  expect(chart).toHaveAttribute("aria-valuetext", "09:04:55: 6 requests, 0 server errors");

  await user.keyboard("{ArrowLeft}");
  expect(chart).toHaveAttribute("aria-valuetext", "09:04:50: 6 requests, 1 server error");
  expect(screen.getByText("6 requests, 1 server error")).toBeVisible();

  await poll();
  expect(screen.getByText("09:00:05")).toBeVisible();
  expect(chart).toHaveAttribute("aria-valuetext", "09:04:50: 6 requests, 1 server error");
});
