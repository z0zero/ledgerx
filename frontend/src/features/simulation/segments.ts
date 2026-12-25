import type { Segment } from "@/components/segment-bar/segment-bar";
import {
  observedOrder,
  outcomeCount,
  outcomeGroups,
  presentOutcome,
  requestName,
} from "@/features/simulation/outcomes";
import type { SimulationRun } from "@/lib/api/types";

/** Smaller runs are told by their legend alone. A bar would only repeat it. */
const SMALLEST_BAR = 5;

/** A bar with one segment per request, and what it says in words. */
export interface SegmentChart {
  /** Empty for runs that are too small for a bar. */
  segments: Segment[];
  legend: Segment[];
  /** The whole bar in one sentence, for screen readers. */
  label: string;
}

export function segmentChart(segments: Segment[], legend: Segment[], label: string): SegmentChart {
  return { segments: segments.length < SMALLEST_BAR ? [] : segments, legend, label };
}

/** The requests of a finished run in the order in which they were settled. */
export function observedSegments(run: SimulationRun) {
  const segments = observedOrder(run).map((request) => {
    const { tone, label } = presentOutcome(request.outcome);
    return { id: String(request.sequence), tone, label: `${requestName(request, run)}: ${label}` };
  });
  const legend = outcomeGroups(run).map(({ outcome, requests }) => ({
    id: outcome,
    tone: presentOutcome(outcome).tone,
    label: outcomeCount(outcome, requests.length),
  }));
  const counts = legend.map((item) => item.label).join(", ");
  return segmentChart(segments, legend, `Requests in the order in which they were settled: ${counts}`);
}
