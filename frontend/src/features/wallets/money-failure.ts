import { ApiError, describeError } from "@/lib/api/client";
import { isOutcomeUnknown } from "@/lib/api/idempotency";

const texts = {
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
 * promise holds because `useTransfer` and `useTopUp` repeat the same request with the same idempotency key.
 */
export function describeMoneyFailure(error: Error, movement: keyof typeof texts) {
  const { detail } = describeError(error);
  if (!isOutcomeUnknown(error)) {
    return detail;
  }
  const { unanswered, safeToRepeat } = texts[movement];
  return `${error instanceof ApiError ? detail : unanswered} ${safeToRepeat}`;
}
