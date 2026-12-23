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

export interface Attempt {
  idempotencyKey: string;
  /** Whether the same payment was sent before, and nobody has seen what became of it. */
  isRepetition: boolean;
}

export interface OpenPayment<Payment> {
  payment: Payment;
  /** When the last attempt was sent. */
  sentAt: string;
}

interface Entry<Payment> extends OpenPayment<Payment> {
  idempotencyKey: string;
  /** Somebody has decided to make another payment instead. */
  isSetAside: boolean;
}

/**
 * The payments of one kind that were sent, but whose outcome nobody has seen yet. Sending one of them again uses the same
 * idempotency key, so the money cannot move twice, whatever was done in the meantime. They are forgotten when the application is
 * loaded again.
 */
export class OpenPayments<Payment extends object> {
  readonly #entries = new Map<string, Entry<Payment>>();

  /** To be called for every request. */
  begin(payment: Payment): Attempt {
    const content = JSON.stringify(payment);
    const open = this.#entries.get(content);
    const idempotencyKey = open?.idempotencyKey ?? createKey();
    const sentAt = new Date().toISOString();
    this.#entries.set(content, { payment, sentAt, idempotencyKey, isSetAside: false });
    return { idempotencyKey, isRepetition: open !== undefined };
  }

  /** Somebody has seen a clear answer, so the next payment like this is a new one. */
  settle(payment: Payment) {
    this.#entries.delete(JSON.stringify(payment));
  }

  /** This one is not offered any more, but still recognized if somebody sends it again. */
  setAside(payment: Payment) {
    const open = this.#entries.get(JSON.stringify(payment));
    if (open) {
      open.isSetAside = true;
    }
  }

  /** The one to try again before any other payment is made. */
  find(isWanted: (payment: Payment) => boolean): OpenPayment<Payment> | undefined {
    return [...this.#entries.values()].findLast(
      ({ payment, isSetAside }) => !isSetAside && isWanted(payment),
    );
  }

  /** What loading the application again does. */
  clear() {
    this.#entries.clear();
  }
}

/** `crypto.randomUUID` does not exist when the page is opened over plain HTTP from another device. */
function createKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
