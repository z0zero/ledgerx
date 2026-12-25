import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/states";
import { ConnectionPool } from "@/features/system/connection-pool";
import { SystemStatus } from "@/features/system/system-status";
import { Traffic } from "@/features/system/traffic";
import { TransactionEngine } from "@/features/system/transaction-engine";
import { BackendUnreachableError, describeError } from "@/lib/api/client";
import { metricsQuery } from "@/lib/api/queries";
import { useHasLasted } from "@/lib/hooks/use-has-lasted";
import { cn } from "@/lib/utils";

/** A server that takes longer to answer is as good as gone. */
const PATIENCE_MS = 10_000;

export function Component() {
  const { data: metrics, error, isFetching, refetch } = useQuery(metricsQuery());
  const isOverdue = useHasLasted(isFetching, PATIENCE_MS);
  // Without data every new attempt starts without an error, and the page would flicker with each of them.
  const [lastError, setLastError] = useState(error);
  if (error && error !== lastError) {
    setLastError(error);
  }

  if (!metrics && lastError) {
    return (
      <>
        <PageHeader title="System" />
        <ErrorState
          {...describeError(lastError)}
          onRetry={() => {
            setLastError(null);
            void refetch();
          }}
        />
      </>
    );
  }

  const failure = error ?? (isOverdue ? new BackendUnreachableError() : null);
  return (
    <>
      <PageHeader title="System" />
      <div aria-busy={!metrics} className="@container">
        <SystemStatus metrics={metrics} failure={failure} />
        <div className={cn("mt-14 grid gap-14 transition-opacity duration-150", failure && "opacity-70")}>
          <Traffic metrics={metrics} />
          <div className="grid gap-x-16 @4xl:grid-cols-2">
            <ConnectionPool pool={metrics?.connectionPool} />
            <TransactionEngine transactions={metrics?.transactions} />
          </div>
        </div>
      </div>
    </>
  );
}
