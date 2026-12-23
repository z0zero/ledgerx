import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { api, fetchInTime, read } from "@/lib/api/client";
import { untilUpToDate } from "@/lib/api/query-client";
import type { SimulationRequest, TransactionFilter, Uuid } from "@/lib/api/types";

/**
 * The shared beginnings of all query keys. Mutations invalidate by them. The user is not part of the keys, because the
 * session empties the cache whenever the account changes.
 */
export const queryKeys = {
  walletList: ["wallets", "list"],
  /** The wallet and its history. */
  wallet: (id: Uuid) => ["wallets", "one", id] as const,
  transactionSearch: ["ledger", "search"],
  transaction: ["ledger", "transaction"],
  reconciliation: ["ledger", "reconciliation"],
  activity: ["activity"],
  scenarios: ["simulations", "scenarios"],
  preview: ["simulations", "preview"],
  run: (id: Uuid) => ["simulations", "run", id] as const,
  metrics: ["system", "metrics"],
  health: ["system", "health"],
} as const;

const RUN_INTERVAL = 1_000;
const METRICS_INTERVAL = 5_000;
const HEALTH_INTERVAL = 15_000;
const HEALTH_LIMIT = 5_000;

export interface PageRequest {
  /** Starts at 0. */
  page?: number;
  size?: number;
}

export function walletsQuery() {
  return queryOptions({
    queryKey: queryKeys.walletList,
    queryFn: ({ signal }) => read(api.GET("/api/v1/wallets", { signal })),
  });
}

export function walletQuery(id: Uuid) {
  return queryOptions({
    queryKey: queryKeys.wallet(id),
    queryFn: ({ signal }) => read(api.GET("/api/v1/wallets/{id}", { params: { path: { id } }, signal })),
  });
}

export function walletTransactionsQuery(id: Uuid, paging: PageRequest = {}) {
  return queryOptions({
    queryKey: [...queryKeys.wallet(id), "transactions", paging],
    queryFn: ({ signal }) =>
      read(api.GET("/api/v1/wallets/{id}/transactions", { params: { path: { id }, query: paging }, signal })),
    // The history of one wallet must never stand under the name of another one.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[2] === id ? previous : undefined),
  });
}

export function transactionsQuery(filter: TransactionFilter = {}) {
  return queryOptions({
    queryKey: [...queryKeys.transactionSearch, filter],
    queryFn: ({ signal }) =>
      read(api.GET("/api/v1/ledger/transactions", { params: { query: filter }, signal })),
    placeholderData: keepPreviousData,
  });
}

export function transactionQuery(id: Uuid) {
  return queryOptions({
    queryKey: [...queryKeys.transaction, id],
    queryFn: ({ signal }) =>
      read(api.GET("/api/v1/ledger/transactions/{id}", { params: { path: { id } }, signal })),
    // The ledger is append-only.
    staleTime: Infinity,
  });
}

export function reconciliationQuery() {
  return queryOptions({
    queryKey: queryKeys.reconciliation,
    queryFn: ({ signal }) => read(api.GET("/api/v1/ledger/reconciliation", { signal })),
  });
}

export function activityQuery(limit: number) {
  return queryOptions({
    queryKey: [...queryKeys.activity, { limit }],
    queryFn: ({ signal }) => read(api.GET("/api/v1/activity", { params: { query: { limit } }, signal })),
    refetchInterval: ({ state }) => untilFinished(state.data?.items) || untilUpToDate(state),
  });
}

export function scenariosQuery() {
  return queryOptions({
    queryKey: queryKeys.scenarios,
    queryFn: ({ signal }) => read(api.GET("/api/v1/sandbox/scenarios", { signal })),
    staleTime: Infinity,
  });
}

/** What the configuration would do. Nothing is stored, so the same configuration always gets the same answer. */
export function simulationPreviewQuery(request: SimulationRequest) {
  return queryOptions({
    queryKey: [...queryKeys.preview, request],
    queryFn: ({ signal }) => read(api.POST("/api/v1/sandbox/simulations/preview", { body: request, signal })),
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
}

export function simulationRunQuery(id: Uuid) {
  return queryOptions({
    queryKey: queryKeys.run(id),
    queryFn: ({ signal }) =>
      read(api.GET("/api/v1/sandbox/simulations/{id}", { params: { path: { id } }, signal })),
    // A finished run never changes again.
    staleTime: ({ state }) => (state.data?.status === "RUNNING" ? 0 : Infinity),
    refetchInterval: ({ state }) => untilFinished(state.data && [state.data]) || untilUpToDate(state),
  });
}

/** The status RUNNING ends without any action in this tab. Whatever shows it is refreshed until then. */
function untilFinished(items: { status: string | null }[] | undefined) {
  return items?.some(({ status }) => status === "RUNNING") ? RUN_INTERVAL : false;
}

/** Keeps the last metrics when the backend goes away. `dataUpdatedAt` tells how old they are. */
export function metricsQuery() {
  return queryOptions({
    queryKey: queryKeys.metrics,
    queryFn: ({ signal }) => read(api.GET("/api/v1/system/metrics", { signal })),
    refetchInterval: METRICS_INTERVAL,
    // The next poll comes soon enough.
    retry: false,
  });
}

export type ApiStatus = "online" | "offline";

/** Never fails: a backend that does not answer is offline. */
export function healthQuery() {
  return queryOptions({
    queryKey: queryKeys.health,
    queryFn: ({ signal }) => checkHealth(signal),
    refetchInterval: HEALTH_INTERVAL,
  });
}

/** Outside of the API client: the health check is public and not part of the API, and `DOWN` arrives as HTTP 503. */
async function checkHealth(signal: AbortSignal): Promise<ApiStatus> {
  try {
    const response = await fetchInTime("/actuator/health", signal, HEALTH_LIMIT);
    const health = (await response.json()) as { status?: string };
    return health.status === "UP" ? "online" : "offline";
  } catch {
    return "offline";
  }
}
