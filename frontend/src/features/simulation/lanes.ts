import type { FlowLane, FlowWallet, LaneKind } from "@/components/transfer-flow/types";
import { isFinished, outcomeCount, outcomeGroups, presentOutcome } from "@/features/simulation/outcomes";
import type {
  Lane,
  Outcome,
  RunStatus,
  SimulatedRequest,
  SimulationPreview,
  SimulationRun,
  TransferDirection,
  WalletOwner,
  WalletRole,
} from "@/lib/api/types";
import { formatCount, formatRupiah, pluralize } from "@/lib/format";

/** Up to this number every request gets a line of its own. More lines would not be readable, so they are grouped. */
const MAX_SINGLE_LANES = 3;

const kinds: Record<string, LaneKind> = {
  COMPLETED: "completed",
  REPLAYED: "replayed",
  DECLINED: "declined",
  REJECTED: "rejected",
  BLOCKED: "blocked",
  ROLLED_BACK: "rolled-back",
  ERROR: "error",
} satisfies Record<Outcome, LaneKind>;

/** Requests that only read have no direction. They are drawn like an attempt to get something out of the source. */
function directionOf(direction: TransferDirection | null) {
  return direction === "DESTINATION_TO_SOURCE" ? "backward" : "forward";
}

/** `Rp80.000`, `10 × Rp10.000`. */
function amountLabel(count: number, amount: number) {
  return count === 1 ? formatRupiah(amount) : `${formatCount(count)} × ${formatRupiah(amount)}`;
}

/** What requests ask for, which is all there is to say until they are decided. */
function requestedLabel(count: number, amount: number | null) {
  return amount === null ? pluralize(count, "read request") : amountLabel(count, amount);
}

function plannedLane(id: string, { direction, amount }: Lane, count: number): FlowLane {
  const label = requestedLabel(count, amount);
  return { id, kind: "planned", direction: directionOf(direction), count, label: () => label };
}

/** The request plan as the server announced it. */
export function lanesOfPreview({ lanes }: SimulationPreview): FlowLane[] {
  const requestCount = lanes.reduce((sum, lane) => sum + lane.count, 0);
  if (requestCount > MAX_SINGLE_LANES) {
    return lanes.map((lane, index) => plannedLane(`plan-${index + 1}`, lane, lane.count));
  }
  return lanes
    .flatMap((lane) => Array.from({ length: lane.count }, () => lane))
    .map((lane, index) => plannedLane(`request-${index + 1}`, lane, 1));
}

function isGrouped(run: SimulationRun) {
  return run.requests.length > MAX_SINGLE_LANES;
}

/** The line that stands for a request in `lanesOfRun`. */
export function laneIdOf(request: SimulatedRequest, run: SimulationRun) {
  return isGrouped(run)
    ? `${directionOf(request.direction)}-${request.outcome}`
    : `request-${request.sequence}`;
}

/** Completed requests show what they moved, as far as it was the same amount every time. */
function completedLabel(requests: SimulatedRequest[], count: number) {
  const [amount, ...others] = new Set(requests.map((request) => request.transferred));
  return amount === null || amount === undefined || others.length > 0
    ? outcomeCount("COMPLETED", count)
    : amountLabel(count, amount);
}

function finishedLane(outcome: Outcome, requests: SimulatedRequest[], run: SimulationRun): FlowLane[] {
  const [first] = requests;
  if (!first) {
    return [];
  }
  const label = (decided: number) => {
    if (decided === 0 && requests.length === 1) {
      return requestedLabel(1, first.amount);
    }
    if (outcome === "COMPLETED") {
      return completedLabel(requests, decided);
    }
    return isGrouped(run) ? outcomeCount(outcome, decided) : presentOutcome(outcome).label;
  };
  return [
    {
      id: laneIdOf(first, run),
      // An outcome that this version does not know must not look like one that went well.
      kind: kinds[outcome] ?? "error",
      direction: directionOf(first.direction),
      count: requests.length,
      label,
    },
  ];
}

const labelsWithoutRequests: Record<RunStatus, string> = {
  RUNNING: "In progress",
  INTERRUPTED: "Interrupted",
  PASSED: "No requests recorded",
  FAILED: "No requests recorded",
};

/** One line per request in small runs, otherwise one per outcome and direction. */
export function lanesOfRun(run: SimulationRun): FlowLane[] {
  if (run.requests.length === 0) {
    const label = labelsWithoutRequests[run.status];
    return [{ id: "run", kind: "planned", direction: "forward", count: 0, label: () => label }];
  }
  if (!isGrouped(run)) {
    // Requests that ran one after the other tell a story. Others have no order, so they are listed like groups.
    const isRace = run.actual !== null && run.actual.peakConcurrency > 1;
    const requests = isRace ? outcomeGroups(run).flatMap((group) => group.requests) : run.requests;
    return requests.flatMap((request) => finishedLane(request.outcome, [request], run));
  }
  return outcomeGroups(run).flatMap(({ outcome, requests }) => {
    const isBackward = (request: SimulatedRequest) => directionOf(request.direction) === "backward";
    return [
      ...finishedLane(
        outcome,
        requests.filter((request) => !isBackward(request)),
        run,
      ),
      ...finishedLane(outcome, requests.filter(isBackward), run),
    ];
  });
}

interface FlowWallets {
  source: FlowWallet;
  destination: FlowWallet;
}

function flowWallets<T extends { role: WalletRole; name: string; owner: WalletOwner }>(
  wallets: T[],
  balancesOf: (wallet: T) => Pick<FlowWallet, "balance" | "before">,
): FlowWallets {
  const withRole = (role: WalletRole): FlowWallet => {
    const wallet = wallets.find((candidate) => candidate.role === role);
    // A gap in the data is shown as such. A balance of Rp0 would be an invention.
    return wallet
      ? {
          name: wallet.name,
          owner: wallet.owner === "ANOTHER_USER" ? "Another user" : undefined,
          ...balancesOf(wallet),
        }
      : { name: role === "SOURCE" ? "Source wallet" : "Destination wallet", balance: Number.NaN };
  };
  return { source: withRole("SOURCE"), destination: withRole("DESTINATION") };
}

export function walletsOfPreview(preview: SimulationPreview) {
  return flowWallets(preview.wallets, ({ balance }) => ({ balance }));
}

/** Runs that are not finished show the balances they started with, because nothing else is known about them. */
export function walletsOfRun(run: SimulationRun) {
  return flowWallets(run.wallets, ({ balanceBefore, balanceAfter }) =>
    isFinished(run)
      ? { balance: balanceAfter ?? Number.NaN, before: balanceBefore }
      : { balance: balanceBefore },
  );
}
