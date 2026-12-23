import { expect, it } from "vitest";
import { describeMoneyFailure, describeOpenPayment } from "@/features/wallets/money-failure";
import { ApiError, BackendUnreachableError } from "@/lib/api/client";
import type { ErrorCode } from "@/lib/api/types";
import { formatTime } from "@/lib/format";

const answer = (status: number, code: ErrorCode) =>
  new ApiError({
    type: "urn:ledgerx:problem:test",
    title: "Refused",
    status,
    detail: "Reason from the server.",
    instance: "/api/v1/transfers",
    code,
    requestId: "req_1",
  });

it.each([
  ["transfer", "the money cannot move twice"],
  ["topUp", "they cannot be added twice"],
] as const)("promises that a %s without an answer can be repeated", (movement, promise) => {
  const message = describeMoneyFailure(new BackendUnreachableError(), movement);

  expect(message).toMatch(/^LedgerX did not answer, so .* may or may not have/);
  expect(message).toContain(`It is safe to try again: ${promise}.`);
});

it("also promises it when the server failed halfway", () => {
  expect(describeMoneyFailure(answer(500, "INTERNAL_ERROR"), "transfer")).toBe(
    "Reason from the server. It is safe to try again: the money cannot move twice.",
  );
});

it("tells somebody who comes back later which attempt this is about", () => {
  const sentAt = "2026-01-01T10:00:00Z";

  expect(describeOpenPayment(sentAt, "transfer")).toBe(
    `Your attempt from ${formatTime(sentAt)} got no answer, so this transfer may or may not have gone through. It is safe to try again: the money cannot move twice.`,
  );
});

it("only gives the reason after a clear refusal", () => {
  expect(describeMoneyFailure(answer(422, "BALANCE_LIMIT_EXCEEDED"), "topUp")).toBe(
    "Reason from the server.",
  );
});
