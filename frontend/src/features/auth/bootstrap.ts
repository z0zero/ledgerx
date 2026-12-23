import { signOutFlag } from "@/features/auth/sign-out-flag";
import { api, hasCode, read, refreshSession, retryDelay } from "@/lib/api/client";
import type { ErrorCode, Session } from "@/lib/api/types";

/** Why it takes longer to start. */
export type Obstacle = "unreachable" | "crowded";

export interface Start {
  /** Null when the visitor has to choose how to go on. */
  session: Session | null;
  /** Whether there are demo sessions, as far as the server has said. */
  demoAvailable: boolean;
}

/**
 * Finds out who uses the application and does not give up before the backend has given a clear answer. Fails only when
 * it is aborted.
 */
export async function bootstrap(signal: AbortSignal, onObstacle: (obstacle: Obstacle) => void) {
  for (let failures = 0; ; failures += 1) {
    signal.throwIfAborted();
    try {
      return await resumeOrStartDemo(signal);
    } catch (error) {
      signal.throwIfAborted();
      onObstacle(hasCode(error, "RATE_LIMITED") ? "crowded" : "unreachable");
      await new Promise((resolve) => setTimeout(resolve, retryDelay(failures, error)));
    }
  }
}

async function resumeOrStartDemo(signal: AbortSignal): Promise<Start> {
  const resumed = await nullAfter("SESSION_EXPIRED", refreshSession());
  // Strict mode starts everything twice, but there must be only one new user.
  signal.throwIfAborted();
  if (resumed || signOutFlag.isSet()) {
    return { session: resumed, demoAvailable: true };
  }
  const session = await startDemo();
  // Somebody who has chosen to sign in meanwhile must not end up in the demo.
  signal.throwIfAborted();
  return { session, demoAvailable: session !== null };
}

/** Null when the server does not run in sandbox mode, because the endpoint does not exist then. */
export function startDemo(): Promise<Session | null> {
  return nullAfter("NOT_FOUND", read(api.POST("/api/v1/auth/demo", { body: {} })));
}

async function nullAfter<T>(code: ErrorCode, answer: Promise<T>) {
  try {
    return await answer;
  } catch (error) {
    if (hasCode(error, code)) {
      return null;
    }
    throw error;
  }
}
