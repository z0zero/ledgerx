import { describe, expect, it } from "vitest";
import { presentActivity } from "@/features/overview/activity";
import type { ActivityItem } from "@/lib/api/types";

function itemOf(item: Partial<ActivityItem> & Pick<ActivityItem, "kind">): ActivityItem {
  return {
    id: "1",
    occurredAt: "2026-12-23T09:02:41Z",
    title: "",
    subject: "",
    amount: null,
    flow: null,
    status: null,
    walletId: null,
    transactionId: null,
    simulationRunId: null,
    ...item,
  };
}

const wallet = itemOf({
  kind: "WALLET_CREATED",
  title: "Wallet created",
  subject: "Wallet A",
  walletId: "w1",
});
const topUp = itemOf({
  kind: "TOP_UP",
  title: "Sandbox funding",
  subject: "Wallet A",
  amount: 100_000,
  flow: "IN",
  status: "POSTED",
  transactionId: "t1",
});
const transfer = itemOf({
  kind: "TRANSFER",
  title: "Transfer",
  subject: "Wallet A to Wallet B",
  amount: 80_000,
  flow: "NEUTRAL",
  status: "POSTED",
  transactionId: "t2",
});
const simulation = itemOf({
  kind: "SIMULATION",
  title: "Concurrent transfers",
  subject: "2 requests",
  status: "PASSED",
  simulationRunId: "0198f0c2-7f3e-7c11-9d52-2f6f0f3f8a01",
});

describe("presentActivity", () => {
  it.each([
    [wallet, "Wallet created: Wallet A"],
    [topUp, "Sandbox funding for Wallet A"],
    [transfer, "Transfer from Wallet A to Wallet B"],
    [simulation, "Concurrent transfers, simulation with 2 requests"],
  ])("reads like a sentence (%#)", (item, sentence) => {
    const { title, joint, subject } = presentActivity(item);
    expect(`${title}${joint} ${subject}`).toBe(sentence);
  });

  it.each([
    ["POSTED", undefined],
    ["PASSED", undefined],
    ["DECLINED", "Declined"],
    ["FAILED", "Failed"],
    ["RUNNING", "Running"],
    ["INTERRUPTED", "Interrupted"],
  ] as const)("says about the status %s: %s", (status, label) => {
    expect(presentActivity({ ...transfer, status }).status?.label).toBe(label);
  });

  it("gives only money that came in a sign", () => {
    expect(presentActivity(topUp).amount).toBe("+Rp100.000");
    expect(presentActivity(transfer).amount).toBe("Rp80.000");
    expect(presentActivity(simulation).amount).toBeUndefined();
  });

  it.each([
    [wallet, "/wallets?wallet=w1"],
    [topUp, "/ledger?tx=t1"],
    [transfer, "/ledger?tx=t2"],
    [simulation, "/playground?run=0198f0c2-7f3e-7c11-9d52-2f6f0f3f8a01"],
  ])("leads to the details (%#)", (item, to) => {
    expect(presentActivity(item).to).toBe(to);
  });
});
