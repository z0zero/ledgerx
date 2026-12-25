import { startTransition } from "react";
import { act, render, screen } from "@testing-library/react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransferFlow } from "@/components/transfer-flow/transfer-flow";
import type { FlowLane, Replay } from "@/components/transfer-flow/types";
import { stubMediaQueries } from "@/test/media-queries";

function laneOf(kind: FlowLane["kind"], label: FlowLane["label"], own: Partial<FlowLane> = {}): FlowLane {
  return { id: kind, kind, direction: "forward", count: 1, label, ...own };
}

const planned = {
  source: { name: "Wallet A", balance: 100_000 },
  destination: { name: "Wallet B", balance: 0 },
  lanes: [laneOf("planned", () => "Rp80.000", { id: "1" }), laneOf("planned", () => "Rp80.000", { id: "2" })],
};

const finished = {
  source: { name: "Wallet A", balance: 20_000, before: 100_000 },
  destination: { name: "Wallet B", balance: 80_000, before: 0 },
  lanes: [
    laneOf("completed", () => "Rp80.000"),
    laneOf("declined", (decided) => (decided === 0 ? "Rp80.000" : "Declined")),
  ],
};

const result =
  "Rp80.000 completed, Wallet A to Wallet B. Declined, Wallet A to Wallet B. Wallet A: Rp20.000. Wallet B: Rp80.000.";

/** What a screen reader says for each lane. */
function spokenLanes() {
  return screen.getAllByRole("listitem").map((item) => {
    const spoken = item.cloneNode(true) as Element;
    spoken.querySelectorAll("[aria-hidden]").forEach((hidden) => hidden.remove());
    return spoken.textContent;
  });
}

describe("what a screen reader gets", () => {
  it("is what each request asks for before a run", () => {
    render(<TransferFlow {...planned} state="planned" />);
    expect(screen.getByRole("list", { name: "Planned requests" })).toBeVisible();
    expect(spokenLanes()).toEqual(["Rp80.000, Wallet A to Wallet B", "Rp80.000, Wallet A to Wallet B"]);
    expect(screen.getByText("Rp100.000")).toBeVisible();
    expect(screen.queryByText(/^Before/)).not.toBeInTheDocument();
  });

  it("is how each request ended after a run", () => {
    render(<TransferFlow {...finished} state="finished" />);
    expect(screen.getByRole("list", { name: "Requests" })).toBeVisible();
    expect(spokenLanes()).toEqual([
      "Rp80.000 completed, Wallet A to Wallet B",
      "Declined, Wallet A to Wallet B",
    ]);
    expect(screen.getByText("Rp20.000")).toBeVisible();
    expect(screen.getByText("Before Rp100.000")).toBeVisible();
  });

  it("says that money came back, where it was meant to go, and which balance is not known", () => {
    render(
      <TransferFlow
        source={{ name: "Private wallet", owner: "Another user", balance: Number.NaN }}
        destination={{ name: "Wallet B", balance: 0 }}
        lanes={[
          laneOf("rolled-back", () => "Rolled back"),
          laneOf("completed", () => "10 × Rp5.000", { count: 10, direction: "backward" }),
        ]}
        state="finished"
      />,
    );
    expect(spokenLanes()).toEqual([
      "Rolled back, Private wallet to Wallet B",
      "10 × Rp5.000 completed, Wallet B to Private wallet",
    ]);
    expect(screen.getByText("Another user")).toBeVisible();
    expect(screen.getByText("Unknown")).toBeVisible();
  });

  it("starts with what the run has shown when the page says so", () => {
    const { rerender } = render(<TransferFlow {...planned} state="running" headline="Simulation running" />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    rerender(<TransferFlow {...finished} state="finished" headline="Double spending prevented" />);
    expect(screen.getByRole("status")).toHaveTextContent(`Double spending prevented. ${result}`);
  });

  it("is no announcement for a run that was over before, also when it comes back after its plan", () => {
    const { rerender } = render(<TransferFlow {...finished} state="finished" />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    rerender(<TransferFlow {...planned} state="planned" />);
    rerender(<TransferFlow {...finished} state="finished" />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("is an announcement once a run is over, until the next one starts", () => {
    const { rerender } = render(<TransferFlow {...planned} state="running" />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    rerender(<TransferFlow {...finished} state="finished" />);
    expect(screen.getByRole("status")).toHaveTextContent(result);
    rerender(<TransferFlow {...planned} state="running" />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

/** Takes several milliseconds to render, like the many small parts of a page do together. */
function Slow() {
  const until = performance.now() + 4;
  while (performance.now() < until);
  return null;
}

describe("a replay", () => {
  const replay: Replay = {
    durationMs: 900,
    events: [
      { laneId: "completed", startedMs: 10, atMs: 500 },
      { laneId: "declined", startedMs: 0, atMs: 900 },
    ],
    balances: [{ atMs: 500, source: 20_000, destination: 80_000 }],
  };

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function play(milliseconds: number) {
    act(() => void vi.advanceTimersByTime(milliseconds));
  }

  /** The balances, the lanes and the announcement at this moment. */
  function shown() {
    const balances = ["Rp100.000", "Rp0", "Rp20.000", "Rp80.000"].filter(
      // The label of a lane may be the same amount.
      (amount) => screen.queryAllByText(amount, { selector: "p" }).length > 0,
    );
    return [...balances, ...spokenLanes(), screen.getByRole("status").textContent];
  }

  const start = ["Rp100.000", "Rp0", "Rp80.000, Wallet A to Wallet B", "Rp80.000, Wallet A to Wallet B", ""];
  const middle = [
    "Rp20.000",
    "Rp80.000",
    "Rp80.000 completed, Wallet A to Wallet B",
    "Rp80.000, Wallet A to Wallet B",
    "",
  ];
  const end = [
    "Rp20.000",
    "Rp80.000",
    "Rp80.000 completed, Wallet A to Wallet B",
    "Declined, Wallet A to Wallet B",
    result,
  ];

  it("shows nothing before it has happened, and plays again after the next run", () => {
    const onReplayEnd = vi.fn();
    const over = <TransferFlow {...finished} state="finished" replay={replay} onReplayEnd={onReplayEnd} />;
    const { rerender } = render(<TransferFlow {...planned} state="running" />);

    for (const round of [1, 2]) {
      rerender(over);
      expect(shown()).toEqual(start);
      play(480);
      expect(shown()).toEqual(start);
      play(60);
      expect(shown()).toEqual(middle);
      play(340);
      expect(shown()).toEqual(middle);
      expect(onReplayEnd).toHaveBeenCalledTimes(round - 1);
      play(60);
      expect(shown()).toEqual(end);
      expect(onReplayEnd).toHaveBeenCalledTimes(round);
      rerender(<TransferFlow {...planned} state="running" />);
    }
  });

  it("goes straight to the end for people who prefer reduced motion", () => {
    stubMediaQueries("(prefers-reduced-motion: reduce)");
    const onReplayEnd = vi.fn();
    render(<TransferFlow {...finished} state="finished" replay={replay} onReplayEnd={onReplayEnd} />);
    expect(shown()).toEqual(end);
    expect(onReplayEnd).toHaveBeenCalledOnce();
  });

  it("stays over when a frame is drawn while React prepares the page without it", async () => {
    vi.useRealTimers();
    // Without act React works like in a browser, in slices with frames in between.
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
    const frames = vi.spyOn(globalThis, "requestAnimationFrame");
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    const slow = Array.from({ length: 25 }, (_, index) => <Slow key={index} />);

    root.render(<TransferFlow {...finished} state="finished" replay={{ ...replay, durationMs: 60_000 }} />);
    await vi.waitFor(() => expect(frames.mock.calls.length).toBeGreaterThan(2));
    startTransition(() =>
      root.render(
        <>
          <TransferFlow {...finished} state="finished" />
          {slow}
          The next page
        </>,
      ),
    );
    await screen.findByText("The next page");
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(shown()).toEqual(end);
    root.unmount();
  });

  it("stops when somebody leaves the page", () => {
    const onReplayEnd = vi.fn();
    const { unmount } = render(
      <TransferFlow {...finished} state="finished" replay={replay} onReplayEnd={onReplayEnd} />,
    );
    play(300);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(onReplayEnd).not.toHaveBeenCalled();
  });
});
