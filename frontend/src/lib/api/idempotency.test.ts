import { expect, it, vi } from "vitest";
import { ApiError, BackendUnreachableError } from "@/lib/api/client";
import { createSubmitter } from "@/lib/api/idempotency";
import type { ErrorCode, Problem } from "@/lib/api/types";

const TRANSFER = { sourceWalletId: "a", destinationWalletId: "b", amount: 80_000 };
const OTHER_TRANSFER = { ...TRANSFER, amount: 80_001 };

const refusal = (status: number, code: ErrorCode) => new ApiError({ status, code, detail: "No." } as Problem);

/** Submits and returns the key that was used. The outcome is either an error or a success. */
async function keyOf(submit: ReturnType<typeof createSubmitter>, input: object, outcome?: Error) {
  let used = "";
  const answer = submit(input, (key) => {
    used = key;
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
  const submit = createSubmitter();

  const first = await keyOf(submit, TRANSFER, failure);
  const second = await keyOf(submit, TRANSFER, failure);
  const third = await keyOf(submit, TRANSFER);

  expect(second).toBe(first);
  expect(third).toBe(first);
});

it.each([
  ["a success", undefined],
  ["a declined transfer", refusal(422, "INSUFFICIENT_FUNDS")],
  ["an invalid input", refusal(400, "VALIDATION_FAILED")],
  ["a missing wallet", refusal(404, "WALLET_NOT_FOUND")],
])("uses a new key after %s", async (_, outcome) => {
  const submit = createSubmitter();

  const first = await keyOf(submit, TRANSFER, outcome);

  expect(await keyOf(submit, TRANSFER)).not.toBe(first);
});

it("remembers a lost answer although the next attempt did not get through", async () => {
  const submit = createSubmitter();

  const lost = await keyOf(submit, TRANSFER, new BackendUnreachableError());
  await keyOf(submit, TRANSFER, refusal(401, "SESSION_EXPIRED"));

  expect(await keyOf(submit, TRANSFER)).toBe(lost);
});

it("uses a new key for another input", async () => {
  const submit = createSubmitter();

  const first = await keyOf(submit, TRANSFER, new BackendUnreachableError());
  const second = await keyOf(submit, OTHER_TRANSFER, new BackendUnreachableError());

  expect(second).not.toBe(first);
  expect(await keyOf(submit, OTHER_TRANSFER)).toBe(second);
});

it("uses one key when the same input is submitted twice at the same time", async () => {
  const submit = createSubmitter();

  const [first, second] = await Promise.all([keyOf(submit, TRANSFER), keyOf(submit, TRANSFER)]);

  expect(second).toBe(first);
});

it("does not mix up submissions when an older answer arrives late", async () => {
  const submit = createSubmitter();
  let answerLate = () => {};
  const late = submit(TRANSFER, () => new Promise<void>((resolve) => (answerLate = resolve)));

  const newer = await keyOf(submit, OTHER_TRANSFER, new BackendUnreachableError());
  answerLate();
  await late;

  expect(await keyOf(submit, OTHER_TRANSFER)).toBe(newer);
});

it("shares nothing between two forms", async () => {
  const lost = await keyOf(createSubmitter(), TRANSFER, new BackendUnreachableError());

  expect(await keyOf(createSubmitter(), TRANSFER)).not.toBe(lost);
});

it("creates valid keys on pages without a secure origin", async () => {
  vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });

  expect(await keyOf(createSubmitter(), TRANSFER)).toMatch(/^[A-Za-z0-9._:-]{8,80}$/);
});
