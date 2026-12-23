import type { FlowLane, FlowWallet } from "@/components/transfer-flow/types";
import { formatRupiah } from "@/lib/format";

export function balanceText(balance: number) {
  return Number.isFinite(balance) ? formatRupiah(balance) : "Unknown";
}

/**
 * A lane for screen readers: `Rp80.000 completed, Wallet A to Wallet B`. Says what the line and its color show, because an
 * amount alone does not tell whether it has arrived.
 */
export function laneText(lane: FlowLane, decided: number, source: FlowWallet, destination: FlowWallet) {
  const label = lane.label(decided);
  const hasArrived = lane.kind === "completed" && decided > 0;
  const outcome = hasArrived && !label.includes("completed") ? " completed" : "";
  const [from, to] = lane.direction === "forward" ? [source, destination] : [destination, source];
  return `${label}${outcome}, ${from.name} to ${to.name}`;
}

/** How a run has ended: what it has shown, then one sentence per lane and per wallet. */
export function resultText(
  lanes: FlowLane[],
  source: FlowWallet,
  destination: FlowWallet,
  headline: string | undefined,
) {
  const outcomes = lanes.map((lane) => laneText(lane, lane.count, source, destination));
  const balances = [source, destination].map(({ name, balance }) => `${name}: ${balanceText(balance)}`);
  const details = `${[...outcomes, ...balances].join(". ")}.`;
  return headline ? `${headline}. ${details}` : details;
}
