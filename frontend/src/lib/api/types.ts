export type Uuid = string;
/** ISO 8601 in UTC. */
export type Instant = string;
/** Whole rupiah. */
export type Rupiah = number;

export type ErrorCode =
  | "VALIDATION_FAILED"
  | "MALFORMED_REQUEST"
  | "IDEMPOTENCY_KEY_REQUIRED"
  | "SAME_WALLET_TRANSFER"
  | "UNAUTHENTICATED"
  | "INVALID_CREDENTIALS"
  | "SESSION_EXPIRED"
  | "ACCESS_DENIED"
  | "NOT_FOUND"
  | "WALLET_NOT_FOUND"
  | "TRANSACTION_NOT_FOUND"
  | "SIMULATION_NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "NOT_ACCEPTABLE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "EMAIL_ALREADY_REGISTERED"
  | "WALLET_NAME_TAKEN"
  | "WALLET_LIMIT_REACHED"
  | "SIMULATION_IN_PROGRESS"
  | "SIMULATION_WALLET"
  | "INSUFFICIENT_FUNDS"
  | "BALANCE_LIMIT_EXCEEDED"
  | "IDEMPOTENCY_KEY_REUSED"
  | "RATE_LIMITED"
  | "SANDBOX_BUSY"
  | "INJECTED_FAULT"
  | "INTERNAL_ERROR"
  | "TEMPORARILY_UNAVAILABLE";

export interface Problem {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  code: ErrorCode;
  requestId: string;
  errors?: { field: string; message: string }[];
  transactionId?: Uuid;
  requested?: Rupiah;
  available?: Rupiah;
  /** Only for a crash that a simulation asked for. */
  entriesWritten?: number;
}

export interface UserProfile {
  id: Uuid;
  displayName: string;
  email: string | null;
  kind: "DEMO" | "REGISTERED";
}

export interface Session {
  accessToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
  user: UserProfile;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export interface Wallet {
  id: Uuid;
  name: string;
  balance: Rupiah;
  currency: "IDR";
  createdAt: Instant;
}

export interface WalletList {
  wallets: Wallet[];
  totalBalance: Rupiah;
}

export type TransactionType = "TOP_UP" | "TRANSFER";
export type TransactionStatus = "POSTED" | "DECLINED";
export type DeclineReason = "INSUFFICIENT_FUNDS";

export interface WalletTransaction {
  transactionId: Uuid;
  type: TransactionType;
  status: TransactionStatus;
  declineReason: DeclineReason | null;
  direction: "IN" | "OUT";
  amount: Rupiah;
  counterparty: string;
  balanceAfter: Rupiah | null;
  note: string | null;
  createdAt: Instant;
}

export interface AccountRef {
  id: Uuid;
  name: string;
  kind: "WALLET" | "FUNDING_SOURCE";
}

export interface LedgerEntry {
  id: number;
  account: AccountRef;
  direction: "DEBIT" | "CREDIT";
  amount: Rupiah;
  balanceBefore: Rupiah;
  balanceAfter: Rupiah;
}

export interface Transaction {
  id: Uuid;
  type: TransactionType;
  status: TransactionStatus;
  declineReason: DeclineReason | null;
  amount: Rupiah;
  currency: "IDR";
  debitAccount: AccountRef;
  creditAccount: AccountRef;
  availableBalance: Rupiah | null;
  note: string | null;
  requestId: string;
  origin: string | null;
  correlationId: Uuid | null;
  createdAt: Instant;
  entries: LedgerEntry[];
}

export type TransactionSource = "ALL" | "WALLETS" | "SIMULATIONS";

export interface ReconciliationReport {
  balanced: boolean;
  checkedAt: Instant;
  durationMs: number;
  accountsChecked: number;
  transactionsChecked: number;
  entriesChecked: number;
  totalDebits: Rupiah;
  totalCredits: Rupiah;
  walletBalances: Rupiah;
  fundingBalance: Rupiah;
  checks: {
    code: "TRANSACTIONS_BALANCED" | "BALANCES_MATCH_ENTRIES" | "BOOKS_CLOSED" | "NO_NEGATIVE_BALANCES";
    passed: boolean;
  }[];
  discrepancies: { account: AccountRef; storedBalance: Rupiah; derivedBalance: Rupiah; difference: number }[];
}

export interface ActivityItem {
  id: string;
  kind: "WALLET_CREATED" | "TOP_UP" | "TRANSFER" | "SIMULATION";
  occurredAt: Instant;
  title: string;
  subject: string;
  amount: Rupiah | null;
  flow: "IN" | "NEUTRAL" | null;
  status: "POSTED" | "DECLINED" | "PASSED" | "FAILED" | "RUNNING" | "INTERRUPTED" | null;
  walletId: Uuid | null;
  transactionId: Uuid | null;
  simulationRunId: Uuid | null;
}

export type ScenarioId =
  | "CONCURRENT_TRANSFERS"
  | "NORMAL_TRANSFER"
  | "INSUFFICIENT_BALANCE"
  | "DUPLICATE_REQUESTS"
  | "FAILED_TRANSACTION"
  | "UNAUTHORIZED_ACCESS"
  | "LEDGER_RECONCILIATION";
export type IdempotencyMode = "SHARED_KEY" | "SHARED_KEY_CHANGED_AMOUNT" | "UNIQUE_KEYS";
export type FaultStage = "AFTER_DEBIT" | "BEFORE_COMMIT";

export interface SimulationConfig {
  startingBalance: Rupiah | null;
  amount: Rupiah | null;
  requestCount: number | null;
  idempotency: IdempotencyMode | null;
  faultStage: FaultStage | null;
  retryAfterFailure: boolean | null;
  driftAmount: Rupiah | null;
}

export interface SimulationRequest {
  scenario: ScenarioId;
  config: Partial<SimulationConfig>;
}

export interface Range {
  min: number;
  max: number;
}

export interface Scenario {
  id: ScenarioId;
  title: string;
  question: string;
  defaults: SimulationConfig;
  limits: {
    startingBalance: Range | null;
    amount: Range | null;
    requestCount: Range | null;
    driftAmount: Range | null;
  };
  options: { idempotency: IdempotencyMode[]; faultStage: FaultStage[]; retryAfterFailure: boolean };
}

export interface OutcomeCounts {
  completed: number;
  replayed: number;
  declined: number;
  rejected: number;
  blocked: number;
  rolledBack: number;
}

export interface ExpectedOutcome {
  determinable: boolean;
  basis: string;
  counts: OutcomeCounts | null;
  finalBalances: { source: Rupiah; destination: Rupiah } | null;
}

export type TransferDirection = "SOURCE_TO_DESTINATION" | "DESTINATION_TO_SOURCE";
export type WalletRole = "SOURCE" | "DESTINATION";
export type WalletOwner = "YOU" | "ANOTHER_USER";

export interface Lane {
  direction: TransferDirection;
  count: number;
  /** Null for requests that only read. */
  amount: Rupiah | null;
}

export interface SimulationPreview {
  scenario: ScenarioId;
  config: SimulationConfig;
  requestCount: number;
  lanes: Lane[];
  totalRequested: Rupiah;
  wallets: { role: WalletRole; name: string; owner: WalletOwner; balance: Rupiah }[];
  expected: ExpectedOutcome;
}

export type Outcome =
  "COMPLETED" | "REPLAYED" | "DECLINED" | "REJECTED" | "BLOCKED" | "ROLLED_BACK" | "ERROR";

export interface HttpHeader {
  name: string;
  value: string;
}

export interface SimulatedRequest {
  sequence: number;
  action: "TRANSFER" | "READ_WALLET" | "READ_HISTORY";
  direction: TransferDirection | null;
  description: string;
  outcome: Outcome;
  reason: string | null;
  explanation: string;
  amount: Rupiah | null;
  available: Rupiah | null;
  transferred: Rupiah | null;
  startedOffsetMs: number;
  durationMs: number;
  decidedOffsetMs: number | null;
  httpStatus: number | null;
  requestId: string | null;
  idempotencyKey: string | null;
  transactionId: Uuid | null;
  entries: LedgerEntry[];
  request: { method: string; path: string; headers: HttpHeader[]; body: string | null };
  response: { status: number; headers: HttpHeader[]; body: string | null } | null;
}

export type CheckCode =
  | "COMPLETED"
  | "REPLAYED"
  | "DECLINED"
  | "REJECTED"
  | "BLOCKED"
  | "ROLLED_BACK"
  | "UNEXPECTED_ERRORS"
  | "CONCURRENCY"
  | "SOURCE_BALANCE"
  | "DESTINATION_BALANCE"
  | "FUNDS_CONSERVED"
  | "LEDGER_ENTRIES"
  | "ANSWERS_MATCH_LEDGER"
  | "LEDGER_BALANCED"
  | "NO_NEGATIVE_BALANCE"
  | "DRIFT_DETECTED";

export interface Check {
  code: CheckCode;
  label: string;
  /** Null when nothing was predicted, so nothing was compared. */
  passed: boolean | null;
  unit: "COUNT" | "RUPIAH" | "STATE";
  expected: number | string | null;
  actual: number | string;
}

export type RunStatus = "RUNNING" | "PASSED" | "FAILED" | "INTERRUPTED";

export interface SimulationRun {
  id: Uuid;
  number: number;
  scenario: ScenarioId;
  config: SimulationConfig;
  status: RunStatus;
  startedAt: Instant;
  finishedAt: Instant | null;
  durationMs: number | null;
  wallets: {
    role: WalletRole;
    id: Uuid;
    name: string;
    owner: WalletOwner;
    balanceBefore: Rupiah;
    balanceAfter: Rupiah | null;
  }[];
  expected: ExpectedOutcome;
  actual: {
    counts: OutcomeCounts;
    errors: number;
    peakConcurrency: number;
    finalBalances: { source: Rupiah; destination: Rupiah };
  } | null;
  checks: Check[];
  requests: SimulatedRequest[];
  drift: {
    walletName: string;
    injected: Rupiah;
    detected: boolean;
    reportedDifference: number;
    revertedAfterwards: boolean;
  } | null;
}

export interface SimulationRunSummary {
  id: Uuid;
  number: number;
  scenario: ScenarioId;
  status: RunStatus;
  startedAt: Instant;
  requestCount: number;
}

export interface SystemMetrics {
  collectedAt: Instant;
  startedAt: Instant;
  uptimeSeconds: number;
  version: string;
  database: { status: "UP" | "DOWN"; version: string | null; pingMs: number | null };
  traffic: {
    windowSeconds: number;
    requests: number;
    requestsPerSecond: number;
    latencyMs: { p50: number | null; p95: number | null; p99: number | null; max: number | null };
    clientErrors: number;
    serverErrors: number;
    injectedFaults: number;
    /** Between 0 and 1, without injected faults. */
    serverErrorRate: number;
    series: { at: Instant; requests: number; serverErrors: number }[];
  };
  connectionPool: { active: number; idle: number; pending: number; total: number; max: number };
  transactions: {
    posted: number;
    declined: number;
    replayed: number;
    keyConflicts: number;
    rolledBack: number;
  };
  memory: { heapUsedBytes: number; heapMaxBytes: number };
}
