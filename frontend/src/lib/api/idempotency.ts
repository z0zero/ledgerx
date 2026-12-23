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

/**
 * Chooses the idempotency keys for one form. A submission keeps its key for as long as its outcome is unknown, so
 * sending it again cannot move the money twice. After a clear answer, or with a different input, the next submission is
 * a new one.
 */
export function createSubmitter() {
  let open: { key: string; input: string } | undefined;

  return async function submit<Answer>(input: object, send: (idempotencyKey: string) => Promise<Answer>) {
    const serialized = JSON.stringify(input);
    const submission = open?.input === serialized ? open : { key: createKey(), input: serialized };
    open = submission;

    const close = () => {
      if (open === submission) {
        open = undefined;
      }
    };
    try {
      const answer = await send(submission.key);
      close();
      return answer;
    } catch (error) {
      if (!isOutcomeUnknown(error)) {
        close();
      }
      throw error;
    }
  };
}

/** `crypto.randomUUID` does not exist when the page is opened over plain HTTP from another device. */
function createKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
