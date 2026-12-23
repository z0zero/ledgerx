import { ApiError, describeError } from "@/lib/api/client";
import { isOutcomeUnknown } from "@/lib/api/idempotency";

export type Movement = "transfer" | "topUp";

const texts: Record<Movement, { unanswered: string; safeToRepeat: string }> = {
  transfer: {
    unanswered: "LedgerX did not answer, so this transfer may or may not have gone through.",
    safeToRepeat: "It is safe to try again: the money cannot move twice.",
  },
  topUp: {
    unanswered: "LedgerX did not answer, so the funds may or may not have been added.",
    safeToRepeat: "It is safe to try again: they cannot be added twice.",
  },
};

/**
 * Why money was not moved. When nobody can say whether it was, the user has to know that another attempt does no harm. The
 * promise holds because `useTransfer` and `useTopUp` repeat the same request with the same idempotency key, and because the form
 * cannot be changed until then.
 */
export function describeMoneyFailure(error: Error, movement: Movement) {
  const { detail } = describeError(error);
  if (!isOutcomeUnknown(error)) {
    return detail;
  }
  const { unanswered, safeToRepeat } = texts[movement];
  return `${error instanceof ApiError ? detail : unanswered} ${safeToRepeat}`;
}
