import type { SystemMetrics } from "@/lib/api/types";

function at(minute: number, second: number) {
  return new Date(2026, 11, 23, 9, minute, second).toISOString();
}

/** From 09:00:00 to 09:04:58, with 6 requests every 5 seconds, twice as many at 09:01:00 and an error at 09:04:50. */
export function metricsOf(changes: Partial<SystemMetrics> = {}): SystemMetrics {
  const series = Array.from({ length: 60 }, (_, step) => ({
    at: at(0, step * 5),
    requests: step === 12 ? 12 : 6,
    serverErrors: step === 58 ? 1 : 0,
  }));
  return {
    collectedAt: at(4, 58),
    startedAt: at(-30, 0),
    uptimeSeconds: 2_098,
    version: "0.1.0",
    database: { status: "UP", version: "18.7", pingMs: 0.8 },
    traffic: {
      windowSeconds: 300,
      requests: 366,
      requestsPerSecond: 1.22,
      latencyMs: { p50: 9.2, p95: 30, p99: 54, max: 81 },
      clientErrors: 0,
      serverErrors: 1,
      injectedFaults: 4,
      serverErrorRate: 1 / 366,
      series,
    },
    connectionPool: { active: 2, idle: 6, pending: 0, total: 8, max: 20 },
    transactions: { posted: 1_133, declined: 806, replayed: 44, keyConflicts: 68, rolledBack: 23 },
    memory: { heapUsedBytes: 72_000_000, heapMaxBytes: 536_870_912 },
    ...changes,
  };
}

/** An instance that nobody has used for a while. */
export function quietMetrics() {
  const { traffic } = metricsOf();
  return metricsOf({
    traffic: {
      ...traffic,
      requests: 0,
      requestsPerSecond: 0,
      latencyMs: { p50: null, p95: null, p99: null, max: null },
      serverErrors: 0,
      injectedFaults: 0,
      serverErrorRate: 0,
      series: traffic.series.map((step) => ({ ...step, requests: 0, serverErrors: 0 })),
    },
  });
}
