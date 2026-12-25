import { notifyManager, QueryClient, type QueryState } from "@tanstack/react-query";
import { ApiError, hasTimedOut, retryDelay } from "@/lib/api/client";

const MAX_RETRIES = 2;
const OUTDATED_INTERVAL = 5_000;

// The page shows that a request is on its way before the next click arrives. The default is a timer, and the second click of a
// double click can be faster than that.
notifyManager.setScheduler(queueMicrotask);

/**
 * The same request gets the same answer again when the server refused it (4xx), so only other failures are repeated. After a
 * long silence it is time to say so first.
 */
function shouldRetry(failures: number, error: Error) {
  const refused = error instanceof ApiError && error.problem.status < 500;
  return !refused && !hasTimedOut(error) && failures < MAX_RETRIES;
}

/**
 * What is on the screen stays there when it cannot be loaded again. It is out of date then, so that is tried until it works,
 * without anybody asking for it.
 */
export function untilUpToDate({ data, error }: QueryState) {
  const refused = error instanceof ApiError && error.problem.status < 500 && error.problem.status !== 429;
  return data !== undefined && error !== null && !refused ? OUTDATED_INTERVAL : false;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // The backend may run on this machine, so being offline says nothing about whether it can be reached.
      queries: {
        networkMode: "always",
        staleTime: 10_000,
        retry: shouldRetry,
        retryDelay,
        refetchInterval: ({ state }) => untilUpToDate(state),
      },
      mutations: { networkMode: "always" },
    },
  });
}
