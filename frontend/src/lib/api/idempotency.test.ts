import { beforeEach, expect, it, vi } from "vitest";
import { ApiError, BackendUnreachableError } from "@/lib/api/client";
import { submitOnce, unanswered } from "@/lib/api/idempotency";
import type { ErrorCode, Problem } from "@/lib/api/types";

const TRANSFER = { sourceWalletId: "a", destinationWalletId: "b", amount: 80_000 };
const OTHER_TRANSFER = { ...TRANSFER, amount: 80_001 };

const refusal = (status: number, code: ErrorCode) => new ApiError({ status, code, detail: "No." } as Problem);

beforeEach(() => unanswered.clear());

/** Submits and returns the key that was used. The outcome is either an error or a success. */
async function keyOf(payment: object, outcome?: Error) {
  let used = "";
  const answer = submitOnce(payment, ({ idempotencyKey }) => {
    used = idempotencyKey;
    return outcome ? Promise.reject(outcome) : Promise.resolve("done");
  });
  if (outcome) {
    await expect(answer).rejects.toBe(outcome);
  } else {
    await expect(answer).resolves.toBe("done");
  }
  return used;
}

it.each([
  ["a lost connection", new BackendUnreachableError()],
  ["a server error", refusal(500, "INTERNAL_ERROR")],
  ["a busy database", refusal(503, "TEMPORARILY_UNAVAILABLE")],
  ["a session problem", refusal(401, "UNAUTHENTICATED")],
  ["a rate limit", refusal(429, "RATE_LIMITED")],
])("keeps the key after %s", async (_, failure) => {
  const first = await keyOf(TRANSFER, failure);
  const second = await keyOf(TRANSFER, failure);
  const third = await keyOf(TRANSFER);

  expect(second).toBe(first);
  expect(third).toBe(first);
});

it.each([
  ["a success", undefined],
  ["a declined transfer", refusal(422, "INSUFFICIENT_FUNDS")],
  ["an invalid input", refusal(400, "VALIDATION_FAILED")],
  ["a missing wallet", refusal(404, "WALLET_NOT_FOUND")],
])("uses a new key after %s", async (_, outcome) => {
  const first = await keyOf(TRANSFER, outcome);

  expect(await keyOf(TRANSFER)).not.toBe(first);
});

it("remembers a lost answer although the next attempt did not get through", async () => {
  const lost = await keyOf(TRANSFER, new BackendUnreachableError());
  await keyOf(TRANSFER, refusal(401, "SESSION_EXPIRED"));

  expect(await keyOf(TRANSFER)).toBe(lost);
});

it.each([
  ["got lost as well", new BackendUnreachableError()],
  ["was clear", undefined],
])("remembers a lost answer although the one to another payment %s", async (_, outcome) => {
  const lost = await keyOf(TRANSFER, new BackendUnreachableError());
  const other = await keyOf(OTHER_TRANSFER, outcome);

  expect(other).not.toBe(lost);
  expect(await keyOf(TRANSFER)).toBe(lost);
});

it("uses one key when the same payment is sent twice at the same time", async () => {
  const [first, second] = await Promise.all([keyOf(TRANSFER), keyOf(TRANSFER)]);

  expect(second).toBe(first);
});

it("does not forget the newer one of two equal payments when an older answer arrives late", async () => {
  let answerLate = () => {};
  const late = submitOnce(TRANSFER, () => new Promise<void>((resolve) => (answerLate = resolve)));
  await keyOf(TRANSFER);

  const newer = await keyOf(TRANSFER, new BackendUnreachableError());
  answerLate();
  await late;

  expect(await keyOf(TRANSFER)).toBe(newer);
});

it("creates valid keys on pages without a secure origin", async () => {
  vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });

  expect(await keyOf(TRANSFER)).toMatch(/^[A-Za-z0-9._:-]{8,80}$/);
});
