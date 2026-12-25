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

const REPEAT_TRANSFER =
  "Trying again here is safe: the money cannot move twice. After a reload or in another tab, check the ledger before you send it again.";
const REPEAT_TOP_UP =
  "Trying again here is safe: they cannot be added twice. After a reload or in another tab, check the ledger before you add them again.";

it.each([
  ["transfer", REPEAT_TRANSFER],
  ["topUp", REPEAT_TOP_UP],
] as const)("says how a %s without an answer can be repeated, and where that ends", (movement, advice) => {
  const message = describeMoneyFailure(new BackendUnreachableError(), movement);

  expect(message).toMatch(/^LedgerX did not answer, so .* may or may not have/);
  expect(message.endsWith(` ${advice}`)).toBe(true);
});

it("also says it when the server failed halfway", () => {
  expect(describeMoneyFailure(answer(500, "INTERNAL_ERROR"), "transfer")).toBe(
    `Reason from the server. ${REPEAT_TRANSFER}`,
  );
});

it("tells somebody who comes back later which attempt this is about", () => {
  const sentAt = "2026-01-01T10:00:00Z";

  expect(describeOpenPayment(sentAt, "transfer")).toBe(
    `Your attempt from ${formatTime(sentAt)} got no answer, so this transfer may or may not have gone through. ${REPEAT_TRANSFER}`,
  );
});

it("only gives the reason after a clear refusal", () => {
  expect(describeMoneyFailure(answer(422, "BALANCE_LIMIT_EXCEEDED"), "topUp")).toBe(
    "Reason from the server.",
  );
});
