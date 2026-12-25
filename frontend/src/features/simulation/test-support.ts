import type {
  Check,
  Lane,
  LedgerEntry,
  Outcome,
  OutcomeCounts,
  RunStatus,
  Scenario,
  ScenarioId,
  SimulatedRequest,
  SimulationConfig,
  SimulationPreview,
  SimulationRun,
  TransferDirection,
} from "@/lib/api/types";

/** Describes one request of a run. Offsets are measured from the start of the request phase. */
export interface RequestSpec {
  outcome: Outcome;
  amount: number | null;
  direction?: TransferDirection | null;
  description?: string;
  startedMs: number;
  durationMs: number;
  /** Set for requests that the ledger posted or declined. */
  decidedMs?: number;
}

interface RunSpec {
  scenario: ScenarioId;
  requests: RequestSpec[];
  source?: number;
  destination?: number;
  status?: RunStatus;
  config?: Partial<SimulationConfig>;
  drift?: SimulationRun["drift"];
}

const emptyConfig: SimulationConfig = {
  startingBalance: null,
  amount: null,
  requestCount: null,
  idempotency: null,
  faultStage: null,
  retryAfterFailure: null,
  driftAmount: null,
};

const countKeys: Partial<Record<Outcome, keyof OutcomeCounts>> = {
  COMPLETED: "completed",
  DECLINED: "declined",
  REPLAYED: "replayed",
  REJECTED: "rejected",
  BLOCKED: "blocked",
  ROLLED_BACK: "rolledBack",
};

export function countsOf(counts: Partial<OutcomeCounts>): OutcomeCounts {
  return { completed: 0, replayed: 0, declined: 0, rejected: 0, blocked: 0, rolledBack: 0, ...counts };
}

/**
 * Builds a run the way the simulation engine reports it. Entries, balances and counts follow from the order of the decisions, so
 * the run is consistent unless a test breaks it on purpose.
 */
export function runOf(spec: RunSpec): SimulationRun {
  const before = { source: spec.source ?? 100_000, destination: spec.destination ?? 0 };
  const ledger = { ...before };
  let nextEntryId = 501;

  const requests = spec.requests.map((request, index) => requestOf(request, index + 1));
  const decided = requests
    .filter((request) => request.decidedOffsetMs !== null)
    .sort((a, b) => (a.decidedOffsetMs ?? 0) - (b.decidedOffsetMs ?? 0));
  for (const request of decided) {
    const isBackward = request.direction === "DESTINATION_TO_SOURCE";
    const debited = isBackward ? "destination" : "source";
    const credited = isBackward ? "source" : "destination";
    request.available = ledger[debited];
    if (request.outcome === "COMPLETED" && request.amount !== null) {
      const { amount } = request;
      const entry = (side: "source" | "destination", direction: LedgerEntry["direction"]): LedgerEntry => {
        const balanceBefore = ledger[side];
        ledger[side] += direction === "DEBIT" ? -amount : amount;
        const account = { id: `wallet-${side}`, name: walletNames[side], kind: "WALLET" as const };
        return { id: nextEntryId++, account, direction, amount, balanceBefore, balanceAfter: ledger[side] };
      };
      request.entries = [entry(debited, "DEBIT"), entry(credited, "CREDIT")];
      request.transferred = amount;
    }
  }

  const status = spec.status ?? "PASSED";
  const isFinished = status === "PASSED" || status === "FAILED";
  const counts = countsOf({});
  for (const { outcome } of requests) {
    const key = countKeys[outcome];
    if (key) {
      counts[key] += 1;
    }
  }
  return {
    id: "0198f0c2-7f3e-7c11-9d52-2f6f0f3f8a01",
    number: 3,
    scenario: spec.scenario,
    config: { ...emptyConfig, ...spec.config },
    status,
    startedAt: "2026-12-23T09:02:41.120Z",
    finishedAt: isFinished ? "2026-12-23T09:02:41.310Z" : null,
    durationMs: isFinished ? Math.max(...requests.map((r) => r.startedOffsetMs + r.durationMs)) : null,
    wallets: [
      {
        role: "SOURCE",
        id: "wallet-source",
        name: walletNames.source,
        owner: "YOU",
        balanceBefore: before.source,
        balanceAfter: isFinished ? ledger.source : null,
      },
      {
        role: "DESTINATION",
        id: "wallet-destination",
        name: walletNames.destination,
        owner: "YOU",
        balanceBefore: before.destination,
        balanceAfter: isFinished ? ledger.destination : null,
      },
    ],
    expected: { determinable: true, basis: "Based on the starting balance.", counts, finalBalances: ledger },
    actual: isFinished
      ? {
          counts,
          errors: requests.filter((request) => request.outcome === "ERROR").length,
          peakConcurrency: Math.max(
            ...requests.map((request) => inFlightAt(request.startedOffsetMs, requests)),
          ),
          finalBalances: { ...ledger },
        }
      : null,
    checks: isFinished
      ? [
          checkOf("COMPLETED", counts.completed, counts.completed),
          checkOf("LEDGER_BALANCED", "Balanced", "Balanced"),
        ]
      : [],
    requests: isFinished ? requests : [],
    drift: spec.drift ?? null,
  };
}

const walletNames = { source: "Wallet A", destination: "Wallet B" };

function inFlightAt(ms: number, requests: SimulatedRequest[]) {
  return requests.filter((r) => r.startedOffsetMs <= ms && ms < r.startedOffsetMs + r.durationMs).length;
}

function requestOf(spec: RequestSpec, sequence: number): SimulatedRequest {
  const isUnanswered = spec.outcome === "ERROR";
  return {
    sequence,
    action: spec.amount === null ? "READ_WALLET" : "TRANSFER",
    direction: spec.direction === undefined ? "SOURCE_TO_DESTINATION" : spec.direction,
    description: spec.description ?? "Transfer",
    outcome: spec.outcome,
    reason: spec.outcome === "DECLINED" ? "Insufficient funds" : null,
    explanation: "",
    amount: spec.amount,
    available: null,
    transferred: isUnanswered ? null : 0,
    startedOffsetMs: spec.startedMs,
    durationMs: spec.durationMs,
    decidedOffsetMs: spec.decidedMs ?? null,
    httpStatus: isUnanswered ? null : 201,
    requestId: isUnanswered ? null : `req_${String(sequence).padStart(12, "0")}`,
    idempotencyKey: null,
    transactionId: null,
    entries: [],
    request: { method: "POST", path: "/api/v1/transfers", headers: [], body: null },
    response: null,
  };
}

export function checkOf(code: Check["code"], expected: Check["expected"], actual: Check["actual"]): Check {
  return { code, label: code, passed: expected === actual, unit: "COUNT", expected, actual };
}

/** 50 transfers of Rp10.000 compete for Rp100.000. The first ten to get the lock complete, whatever their number is. */
export function fiftyTransfers(): SimulationRun {
  const requests = Array.from({ length: 50 }, (_, index): RequestSpec => {
    // 17 and 50 have no common divisor, so this visits every position once and mixes the order.
    const position = (index * 17) % 50;
    const decidedMs = 14 + position * 1.6;
    return {
      outcome: position < 10 ? "COMPLETED" : "DECLINED",
      amount: 10_000,
      startedMs: 0.2 + index * 0.05,
      // Answers arrive in yet another order.
      durationMs: decidedMs + 2 + (index % 7) * 3,
      decidedMs,
    };
  });
  return runOf({ scenario: "CONCURRENT_TRANSFERS", requests, config: { requestCount: 50, amount: 10_000 } });
}

export function previewOf(spec: {
  scenario: ScenarioId;
  lanes: Lane[];
  config?: Partial<SimulationConfig>;
  expected?: SimulationPreview["expected"];
  source?: number;
  destination?: number;
}): SimulationPreview {
  const requestCount = spec.lanes.reduce((sum, lane) => sum + lane.count, 0);
  return {
    scenario: spec.scenario,
    config: { ...emptyConfig, ...spec.config },
    requestCount,
    lanes: spec.lanes,
    totalRequested: spec.lanes.reduce((sum, lane) => sum + lane.count * (lane.amount ?? 0), 0),
    wallets: [
      { role: "SOURCE", name: "Wallet A", owner: "YOU", balance: spec.source ?? 100_000 },
      { role: "DESTINATION", name: "Wallet B", owner: "YOU", balance: spec.destination ?? 0 },
    ],
    expected: spec.expected ?? { determinable: false, basis: "", counts: null, finalBalances: null },
  };
}

export function scenarioOf(spec: Partial<Scenario> & Pick<Scenario, "id">): Scenario {
  return {
    title: "",
    question: "",
    defaults: emptyConfig,
    limits: { startingBalance: null, amount: null, requestCount: null, driftAmount: null },
    options: { idempotency: [], faultStage: [], retryAfterFailure: false },
    ...spec,
  };
}
