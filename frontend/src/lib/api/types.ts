import type { components, paths } from "@/lib/api/schema";

/*
 * Names for what the API sends and accepts. `npm run generate:api` generates the definitions from the API document of the backend,
 * so the compiler finds every place that a change of the API affects.
 */

type Schemas = components["schemas"];

export type Uuid = string;
/** ISO 8601 in UTC. */
export type Instant = string;
/** Whole rupiah. */
export type Rupiah = number;

export type Problem = Schemas["Problem"];
export type ErrorCode = Problem["code"];

export type Session = Schemas["Session"];
export type UserProfile = Schemas["UserProfile"];

export type Wallet = Schemas["Wallet"];
export type WalletList = Schemas["WalletList"];
export type WalletTransaction = Schemas["WalletTransaction"];
export type WalletTransactionPage = Schemas["WalletTransactionPage"];

export type Transaction = Schemas["Transaction"];
export type TransactionType = Transaction["type"];
export type TransactionStatus = Transaction["status"];
export type DeclineReason = NonNullable<Transaction["declineReason"]>;
export type TransactionFilter = NonNullable<
  paths["/api/v1/ledger/transactions"]["get"]["parameters"]["query"]
>;
export type TransactionSource = NonNullable<TransactionFilter["source"]>;
export type LedgerEntry = Schemas["LedgerEntry"];
export type AccountRef = Schemas["AccountRef"];
export type ReconciliationReport = Schemas["ReconciliationReport"];
export type ActivityItem = Schemas["ActivityItem"];

export type Scenario = Schemas["Scenario"];
export type ScenarioId = Scenario["id"];
export type Range = Schemas["Range"];
export type SimulationConfig = Schemas["SimulationConfig"];
export type IdempotencyMode = NonNullable<SimulationConfig["idempotency"]>;
export type FaultStage = NonNullable<SimulationConfig["faultStage"]>;

export type SimulationRequest = Schemas["SimulationRequest"];
export type SimulationPreview = Schemas["SimulationPreview"];
export type ExpectedOutcome = Schemas["ExpectedOutcome"];
export type Lane = Schemas["Lane"];
export type TransferDirection = Lane["direction"];

export type SimulationRun = Schemas["SimulationRun"];
export type RunStatus = SimulationRun["status"];
export type WalletRole = SimulationRun["wallets"][number]["role"];
export type WalletOwner = SimulationRun["wallets"][number]["owner"];
export type OutcomeCounts = Schemas["OutcomeCounts"];
export type Check = Schemas["Check"];
export type CheckCode = Check["code"];
export type SimulatedRequest = Schemas["SimulatedRequest"];
export type Outcome = SimulatedRequest["outcome"];
export type HttpHeader = Schemas["HttpHeader"];

export type SystemMetrics = Schemas["SystemMetrics"];
