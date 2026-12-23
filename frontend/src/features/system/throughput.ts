import type { SystemMetrics } from "@/lib/api/types";
import { formatClock, formatCount, pluralize } from "@/lib/format";

/** How many requests arrived within a few seconds. */
export type Step = SystemMetrics["traffic"]["series"][number];

/** The step with the most requests. It fills the height of the chart. */
export function busiestStep(series: Step[]) {
  return series.reduce<Step | undefined>(
    (busiest, step) => (step.requests > (busiest?.requests ?? 0) ? step : busiest),
    undefined,
  );
}

export function describeStep({ at, requests, serverErrors }: Step) {
  return `${formatClock(at)}: ${pluralize(requests, "request")}, ${pluralize(serverErrors, "server error")}`;
}

/** The chart in a few words, for everybody who does not see it. */
export function summarize(series: Step[], secondsPerStep: number) {
  const busiest = busiestStep(series);
  const errors = series.reduce((sum, step) => sum + step.serverErrors, 0);
  return busiest
    ? `The busiest ${secondsPerStep} seconds started at ${formatClock(busiest.at)} with ${pluralize(busiest.requests, "request")}. ${pluralize(errors, "server error")} in the whole time.`
    : "There were no requests.";
}

const moves: Partial<Record<string, (index: number, last: number) => number>> = {
  ArrowLeft: (index) => Math.max(0, index - 1),
  ArrowRight: (index, last) => Math.min(last, index + 1),
  Home: () => 0,
  End: (_, last) => last,
};

/** Where a key leads to in a chart of `count` steps. Undefined for all keys that mean something else. */
export function moveByKey(key: string, index: number, count: number) {
  return moves[key]?.(index, count - 1);
}

/** `0`, `<0.1`, `2.2`, `14`. A rate that is not zero never reads as zero. */
export function formatRate(perSecond: number) {
  if (perSecond > 0 && perSecond < 0.05) {
    return "<0.1";
  }
  return perSecond > 0 && perSecond < 9.95 ? perSecond.toFixed(1) : formatCount(Math.round(perSecond));
}
