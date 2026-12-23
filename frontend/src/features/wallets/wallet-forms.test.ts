import { describe, expect, it } from "vitest";
import {
  newTransfer,
  parseNewWallet,
  parseTopUp,
  parseTransfer,
  withSource,
  type TransferDraft,
} from "@/features/wallets/wallet-forms";
import type { Wallet } from "@/lib/api/types";

const [a, b, c] = ["a", "b", "c"].map((id): Wallet => {
  return { id, name: `Wallet ${id}`, balance: 100, currency: "IDR", createdAt: "2026-01-01T00:00:00Z" };
}) as [Wallet, Wallet, Wallet];

const transfer = { sourceWalletId: "a", destinationWalletId: "b", amount: 500, note: "" };
const parse = (draft: TransferDraft) => parseTransfer(draft, [a, b, c]);

it("sends the name of a wallet without the spaces around it", () => {
  expect(parseNewWallet({ name: "  Holiday savings " })).toEqual({ input: { name: "Holiday savings" } });
  expect(parseNewWallet({ name: "   " }).errors).toEqual({ name: "Enter a name." });
});

it.each([
  [null, false],
  [0, false],
  [1, true],
  [1_000_000_000, true],
  [1_000_000_001, false],
])("knows whether %s can be sent", (amount, isAllowed) => {
  for (const { input, errors } of [parseTopUp("a", { amount }), parse({ ...transfer, amount })]) {
    expect(input?.amount).toBe(isAllowed ? amount : undefined);
    expect(errors?.amount).toBe(isAllowed ? undefined : "Enter an amount between Rp1 and Rp1.000.000.000.");
  }
});

describe("a transfer", () => {
  it("has a destination from the start only if there is no choice", () => {
    expect(newTransfer(a, [a, b])).toEqual({ ...transfer, amount: null });
    expect(newTransfer(b, [a, b])).toMatchObject({ sourceWalletId: "b", destinationWalletId: "a" });
    expect(newTransfer(a, [a, b, c]).destinationWalletId).toBe("");
  });

  it("turns around when its destination becomes the source", () => {
    expect(withSource(transfer, "b")).toEqual({
      ...transfer,
      sourceWalletId: "b",
      destinationWalletId: "a",
    });
    expect(withSource(transfer, "c")).toEqual({ ...transfer, sourceWalletId: "c" });
  });

  it("only has a note if somebody wrote one", () => {
    expect(parse({ ...transfer, note: "  " }).input).not.toHaveProperty("note");
    expect(parse({ ...transfer, note: " Train ticket " }).input?.note).toBe("Train ticket");
  });

  it("names everything that is missing at once", () => {
    const empty = { sourceWalletId: "", destinationWalletId: "", amount: null, note: "" };
    expect(Object.keys(parse(empty).errors ?? {})).toEqual([
      "sourceWalletId",
      "destinationWalletId",
      "amount",
    ]);
  });

  it("asks for another wallet instead of one that is gone", () => {
    expect(parseTransfer(transfer, [a, c]).errors).toEqual({ destinationWalletId: "Choose a wallet." });
    expect(parseTransfer(transfer, [b, c]).errors).toEqual({ sourceWalletId: "Choose a wallet." });
  });
});
