import { useCallback, useSyncExternalStore } from "react";
import { notifyManager, useQueryClient } from "@tanstack/react-query";

/** Why something on the screen could not be loaded again, if that is so. It may be out of date until the next attempt works. */
export function useRefreshFailure() {
  const queries = useQueryClient().getQueryCache();
  const subscribe = useCallback(
    (onChange: () => void) => queries.subscribe(notifyManager.batchCalls(onChange)),
    [queries],
  );
  return useSyncExternalStore(subscribe, () => {
    const failed = queries
      .findAll({ type: "active" })
      .find(({ state }) => state.data !== undefined && state.error !== null);
    return failed?.state.error ?? null;
  });
}
