/** How the requests of a lane ended, or `planned` as long as nothing is known about them. */
export type LaneKind =
  "planned" | "completed" | "replayed" | "declined" | "rejected" | "blocked" | "rolled-back" | "error";

/** One line between the two wallets. Stands for one request or for a group of requests with the same outcome. */
export interface FlowLane {
  id: string;
  kind: LaneKind;
  /** Where the money was meant to go: from the source to the destination, or back. */
  direction: "forward" | "backward";
  /** The number of requests in this lane. */
  count: number;
  /**
   * The text of the lane, for example `Rp80.000`, `10 × Rp10.000` or `40 declined`. Called with the number of requests that
   * have been decided so far, so a group can count up while a run is replayed.
   */
  label: (decided: number) => string;
}

export interface FlowWallet {
  name: string;
  /** `NaN` when the balance is not known. */
  balance: number;
  /** The balance before the run. Shown below the balance when it is set. */
  before?: number;
  /** Set when the wallet belongs to somebody else. */
  owner?: string;
}

/**
 * A finished run, prepared for viewing. The order of the events and every balance were observed. Only the time axis is
 * stretched, because most runs are over within milliseconds.
 */
export interface Replay {
  durationMs: number;
  /** One event per request, in the order in which the ledger decided. The request itself was sent at `startedMs`. */
  events: { startedMs: number; atMs: number; laneId: string }[];
  /** The balances after each posted transfer, in the same order. */
  balances: { atMs: number; source: number; destination: number }[];
}
