import { ApiError, describeError } from "@/lib/api/client";
import { isOutcomeUnknown } from "@/lib/api/idempotency";

export type Movement = "transfer" | "topUp";

const texts: Record<Movement, { unanswered: string; unseen: string; safeToRepeat: string }> = {
  transfer: {
    unanswered: "LedgerX did not answer, so this transfer may or may not have gone through.",
    unseen: "This transfer may or may not have gone through.",
    safeToRepeat: "It is safe to try again: the money cannot move twice.",
  },
  topUp: {
    unanswered: "LedgerX did not answer, so the funds may or may not have been added.",
    unseen: "These funds may or may not have been added.",
    safeToRepeat: "It is safe to try again: they cannot be added twice.",
  },
};

/**
 * Why nobody can say that the money was moved. There is no error if somebody has left before the answer, or comes back later. When
 * the money may have moved, the user has to know that another attempt does no harm. The promise holds because `OpenPayments` knows
 * the payment again, and because the form cannot be changed until then.
 */
export function describeMoneyFailure(error: Error | null, movement: Movement) {
  const { unanswered, unseen, safeToRepeat } = texts[movement];
  if (!error) {
    return `${unseen} ${safeToRepeat}`;
  }
  const { detail } = describeError(error);
  if (!isOutcomeUnknown(error)) {
    return detail;
  }
  return `${error instanceof ApiError ? detail : unanswered} ${safeToRepeat}`;
}
