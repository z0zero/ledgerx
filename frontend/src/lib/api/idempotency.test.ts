import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, BackendUnreachableError } from "@/lib/api/client";
import { isOutcomeUnknown, OpenPayments } from "@/lib/api/idempotency";
import type { ErrorCode, Problem } from "@/lib/api/types";

const refusal = (status: number, code: ErrorCode) => new ApiError({ status, code, detail: "No." } as Problem);

it.each([
  ["a lost connection", new BackendUnreachableError(), true],
  ["a server error", refusal(500, "INTERNAL_ERROR"), true],
  ["a busy database", refusal(503, "TEMPORARILY_UNAVAILABLE"), true],
  ["a session problem", refusal(401, "UNAUTHENTICATED"), true],
  ["a rate limit", refusal(429, "RATE_LIMITED"), true],
  ["an invalid input", refusal(400, "VALIDATION_FAILED"), false],
  ["a missing wallet", refusal(404, "WALLET_NOT_FOUND"), false],
  ["a wallet that is too full", refusal(422, "BALANCE_LIMIT_EXCEEDED"), false],
])("knows whether the money may have moved after %s", (_, error, isUnknown) => {
  expect(isOutcomeUnknown(error)).toBe(isUnknown);
});

describe("open payments", () => {
  interface Payment {
    from: string;
    to: string;
    amount: number;
    note?: string;
  }

  const RENT: Payment = { from: "a", to: "b", amount: 80_000 };
  const TRAIN: Payment = { from: "a", to: "b", amount: 25_000 };
  const anyOf = () => true;

  let open: OpenPayments<Payment>;
  const keyOf = (payment: Payment) => open.begin(payment).idempotencyKey;

  beforeEach(() => {
    open = new OpenPayments();
  });

  it("keep their key, whatever else is sent in the meantime", () => {
    const first = open.begin(RENT);
    const other = open.begin(TRAIN);
    open.settle(TRAIN);

    expect(open.begin({ ...RENT })).toEqual({ idempotencyKey: first.idempotencyKey, isRepetition: true });
    expect([first.isRepetition, other.isRepetition]).toEqual([false, false]);
    expect(other.idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it("are done once somebody has seen the outcome, so the next one like it is new", () => {
    const first = open.begin(RENT);
    open.settle({ ...RENT });

    const next = open.begin(RENT);
    expect(next.isRepetition).toBe(false);
    expect(next.idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it.each<[string, Partial<Payment>]>([
    ["amount", { amount: 1 }],
    ["source", { from: "c" }],
    ["destination", { to: "c" }],
    ["note", { note: "March" }],
  ])("are not confused with one that has another %s", (_, change) => {
    expect(keyOf({ ...RENT, ...change })).not.toBe(keyOf(RENT));
  });

  it("are offered again, the latest one first", () => {
    open.begin(RENT);
    open.begin(TRAIN);

    expect(open.find(anyOf)?.payment).toEqual(TRAIN);
    expect(open.find(({ amount }) => amount === RENT.amount)?.payment).toEqual(RENT);
    open.settle(TRAIN);
    expect(open.find(anyOf)?.payment).toEqual(RENT);
    open.settle(RENT);
    expect(open.find(anyOf)).toBeUndefined();
  });

  it("are not offered any more once they are set aside, but still recognized", () => {
    const key = keyOf(RENT);
    open.setAside(RENT);

    expect(open.find(anyOf)).toBeUndefined();
    expect(open.begin(RENT)).toEqual({ idempotencyKey: key, isRepetition: true });
    // Somebody has sent it after all.
    expect(open.find(anyOf)?.payment).toEqual(RENT);
  });

  it("know when they were sent the last time", () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T10:00:00Z") });
    open.begin(RENT);
    vi.setSystemTime(new Date("2026-01-01T10:05:00Z"));
    open.begin(RENT);

    expect(open.find(anyOf)?.sentAt).toBe("2026-01-01T10:05:00.000Z");
  });

  it("have valid keys on pages without a secure origin", () => {
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });

    expect(keyOf(RENT)).toMatch(/^[A-Za-z0-9._:-]{8,80}$/);
  });
});
