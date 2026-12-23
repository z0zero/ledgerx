import { ApiError } from "@/lib/api/client";

/**
 * Whether the server may have done its work although the answer is a failure. An answer about the session or a rate
 * limit does not count as clear: it says nothing about an earlier attempt whose answer got lost.
 */
export function isOutcomeUnknown(error: unknown) {
  if (!(error instanceof ApiError)) {
    return true;
  }
  const { status } = error.problem;
  return status >= 500 || status === 401 || status === 429;
}

/** The keys of all payments without a clear answer. Somebody may leave the page and send one of them again later. */
export const unanswered = new Map<string, string>();

/**
 * Sends a payment with an idempotency key. It keeps the key for as long as its outcome is unknown, so sending it again cannot
 * move the money twice, whatever else was sent in the meantime. After a clear answer the same payment is a new one.
 */
export async function submitOnce<Answer>(payment: object, send: (idempotencyKey: string) => Promise<Answer>) {
  const content = JSON.stringify(payment);
  const key = unanswered.get(content) ?? createKey();
  unanswered.set(content, key);

  const settle = () => {
    // By now the same payment may have been sent again with another key.
    if (unanswered.get(content) === key) {
      unanswered.delete(content);
    }
  };
  try {
    const answer = await send(key);
    settle();
    return answer;
  } catch (error) {
    if (!isOutcomeUnknown(error)) {
      settle();
    }
    throw error;
  }
}

/** `crypto.randomUUID` does not exist when the page is opened over plain HTTP from another device. */
function createKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
