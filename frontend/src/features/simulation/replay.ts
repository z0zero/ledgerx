import type { Replay } from "@/components/transfer-flow/types";
import { laneIdOf } from "@/features/simulation/lanes";
import { isFinished, observedAtMs, observedOrder } from "@/features/simulation/outcomes";
import type { SimulatedRequest, SimulationRun } from "@/lib/api/types";

const SHORTEST_MS = 900;
const LONGEST_MS = 1600;
/** Every request adds a little, so that many balance changes in a row can still be followed. */
const PER_REQUEST_MS = 15;

/**
 * Prepares a finished run for viewing. Undefined when there is nothing to replay or when the times are unusable. The result can
 * still be shown then, only without motion.
 */
export function replayOf(run: SimulationRun): Replay | undefined {
  const requests = observedOrder(run);
  const lastMs = Math.max(...requests.map(observedAtMs));
  if (!isFinished(run) || !Number.isFinite(lastMs) || lastMs <= 0) {
    return undefined;
  }
  const durationMs = Math.min(SHORTEST_MS + PER_REQUEST_MS * (requests.length - 1), LONGEST_MS);
  // One factor for the whole run keeps the distances between the events in proportion. The ledger and the client read
  // different clocks, so a decision can seem to lie slightly before the start.
  const stretch = (offsetMs: number) => (Math.max(offsetMs, 0) / lastMs) * durationMs;
  return {
    durationMs,
    events: requests.map((request) => {
      const atMs = stretch(observedAtMs(request));
      const startedMs = Math.min(stretch(request.startedOffsetMs), atMs);
      return { startedMs, atMs, laneId: laneIdOf(request, run) };
    }),
    balances: balancesAfter(requests, run).map(({ request, ...balances }) => ({
      atMs: stretch(observedAtMs(request)),
      ...balances,
    })),
  };
}

/** The balances that the ledger recorded with each transfer. Nothing is calculated, so every balance shown has existed. */
function balancesAfter(requests: SimulatedRequest[], run: SimulationRun) {
  const source = run.wallets.find(({ role }) => role === "SOURCE");
  const destination = run.wallets.find(({ role }) => role === "DESTINATION");
  if (!source || !destination) {
    return [];
  }
  let latest = { source: source.balanceBefore, destination: destination.balanceBefore };
  return requests
    .filter((request) => request.entries.length > 0)
    .map((request) => {
      const recorded = (walletId: string) =>
        request.entries.find((entry) => entry.account.id === walletId)?.balanceAfter;
      latest = {
        source: recorded(source.id) ?? latest.source,
        destination: recorded(destination.id) ?? latest.destination,
      };
      return { request, ...latest };
    });
}
