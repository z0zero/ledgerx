import { ApiError, describeError } from "@/lib/api/client";
import { isOutcomeUnknown } from "@/lib/api/idempotency";
import { formatTime } from "@/lib/format";

export type Movement = "transfer" | "topUp";

const texts: Record<Movement, { unclear: string; howToRepeat: string }> = {
  transfer: {
    unclear: "so this transfer may or may not have gone through.",
    howToRepeat:
      "Trying again here is safe: the money cannot move twice. After a reload or in another tab, check the ledger before you send it again.",
  },
  topUp: {
    unclear: "so the funds may or may not have been added.",
    howToRepeat:
      "Trying again here is safe: they cannot be added twice. After a reload or in another tab, check the ledger before you add them again.",
  },
};

/**
 * Why there is no good news. When the money may have moved all the same, the user has to know which way to repeat the payment does
 * no harm. The form can promise that, because `OpenPayments` recognizes the payment, and because nobody can change it in the
 * locked form. Neither survives a reload or reaches another tab. There, the same payment would be a new one.
 */
export function describeMoneyFailure(error: Error, movement: Movement) {
  const { unclear, howToRepeat } = texts[movement];
  const { detail } = describeError(error);
  if (!isOutcomeUnknown(error)) {
    return detail;
  }
  return `${error instanceof ApiError ? detail : `LedgerX did not answer, ${unclear}`} ${howToRepeat}`;
}

/** For somebody who opens the form and finds an earlier payment in it, whose outcome nobody has seen. */
export function describeOpenPayment(sentAt: string, movement: Movement) {
  const { unclear, howToRepeat } = texts[movement];
  return `Your attempt from ${formatTime(sentAt)} got no answer, ${unclear} ${howToRepeat}`;
}
