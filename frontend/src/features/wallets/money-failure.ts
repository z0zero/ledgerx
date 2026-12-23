import { ApiError, describeError } from "@/lib/api/client";
import { isOutcomeUnknown } from "@/lib/api/idempotency";
import { formatTime } from "@/lib/format";

export type Movement = "transfer" | "topUp";

const texts: Record<Movement, { unclear: string; safeToRepeat: string }> = {
  transfer: {
    unclear: "so this transfer may or may not have gone through.",
    safeToRepeat: "It is safe to try again: the money cannot move twice.",
  },
  topUp: {
    unclear: "so the funds may or may not have been added.",
    safeToRepeat: "It is safe to try again: they cannot be added twice.",
  },
};

/**
 * Why there is no good news. When the money may have moved all the same, the user has to know that another attempt does no harm.
 * That promise holds because `OpenPayments` recognizes the payment, and because nobody can change it in the locked form.
 */
export function describeMoneyFailure(error: Error, movement: Movement) {
  const { unclear, safeToRepeat } = texts[movement];
  const { detail } = describeError(error);
  if (!isOutcomeUnknown(error)) {
    return detail;
  }
  return `${error instanceof ApiError ? detail : `LedgerX did not answer, ${unclear}`} ${safeToRepeat}`;
}

/** For somebody who opens the form and finds an earlier payment in it, whose outcome nobody has seen. */
export function describeOpenPayment(sentAt: string, movement: Movement) {
  const { unclear, safeToRepeat } = texts[movement];
  return `Your attempt from ${formatTime(sentAt)} got no answer, ${unclear} ${safeToRepeat}`;
}
