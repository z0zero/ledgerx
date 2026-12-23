import { QueryClient } from "@tanstack/react-query";
import { ApiError, retryDelay } from "@/lib/api/client";

const MAX_RETRIES = 2;

/** The same request gets the same answer again when the server refused it (4xx), so only other failures are repeated. */
function shouldRetry(failures: number, error: Error) {
  const refused = error instanceof ApiError && error.problem.status < 500;
  return !refused && failures < MAX_RETRIES;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // The backend may run on this machine, so being offline says nothing about whether it can be reached.
      queries: { networkMode: "always", staleTime: 10_000, retry: shouldRetry, retryDelay },
      mutations: { networkMode: "always" },
    },
  });
}
