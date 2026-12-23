import type { ReactNode } from "react";
import { Check, Minus, TriangleAlert, X } from "lucide-react";
import { Kpi, KpiStrip } from "@/components/kpi-strip";
import { StatusLabel } from "@/components/status";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingText } from "@/features/system/pending-text";
import { BackendUnreachableError, describeError } from "@/lib/api/client";
import type { SystemMetrics } from "@/lib/api/types";
import { formatClock, formatCount, formatDuration, formatShare, formatUptime, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

interface SystemStatusProps {
  /** Undefined while they are loading. */
  metrics: SystemMetrics | undefined;
  /** Why the metrics are not up to date. */
  failure: Error | null;
}

/** What somebody on call wants to know first: is everything up, and does anything fail? */
export function SystemStatus({ metrics, failure }: SystemStatusProps) {
  return (
    <>
      <KpiStrip>
        <Kpi label="API">
          {metrics ? (
            <ApiStatus
              uptimeSeconds={metrics.uptimeSeconds}
              isReachable={!(failure instanceof BackendUnreachableError)}
            />
          ) : (
            <KpiSkeleton className="w-58" />
          )}
        </Kpi>
        <Kpi label="Database">
          {metrics ? (
            <DatabaseStatus database={metrics.database} isKnown={!failure} />
          ) : (
            <KpiSkeleton className="w-75" />
          )}
        </Kpi>
        <Kpi label="Server errors">
          {metrics ? (
            <ServerErrors traffic={metrics.traffic} isStale={Boolean(failure)} />
          ) : (
            <KpiSkeleton className="w-58" />
          )}
        </Kpi>
      </KpiStrip>
      <div className="mt-7 text-label text-pretty text-muted-foreground md:pl-3">
        <p>The numbers cover every visitor of this instance, not only you.</p>
        <div role="status">
          {metrics ? (
            <LastUpdate time={formatClock(metrics.collectedAt)} failure={failure} />
          ) : (
            <PendingText text={undefined} className="w-48" />
          )}
        </div>
      </div>
    </>
  );
}

function KpiSkeleton({ className }: { className: string }) {
  return <Skeleton className={cn("my-[0.1lh] h-[0.8lh]", className)} />;
}

/** The figure that belongs to a state, in the size of running text. */
function Annotation({ children }: { children: ReactNode }) {
  return <span className="text-label font-normal text-muted-foreground">{children}</span>;
}

function ApiStatus({ uptimeSeconds, isReachable }: { uptimeSeconds: number; isReachable: boolean }) {
  return isReachable ? (
    <>
      <StatusLabel tone="success" icon={Check} size="md">
        Online
      </StatusLabel>
      <Annotation>for {formatUptime(uptimeSeconds)}</Annotation>
    </>
  ) : (
    <StatusLabel tone="danger" icon={X} size="md">
      Offline
    </StatusLabel>
  );
}

function DatabaseStatus({ database, isKnown }: { database: SystemMetrics["database"]; isKnown: boolean }) {
  if (!isKnown) {
    return (
      <StatusLabel tone="neutral" icon={Minus} size="md">
        Unknown
      </StatusLabel>
    );
  }
  return database.status === "UP" ? (
    <>
      <StatusLabel tone="success" icon={Check} size="md">
        Online
      </StatusLabel>
      {database.pingMs !== null && <Annotation>answers in {formatDuration(database.pingMs)}</Annotation>}
    </>
  ) : (
    <StatusLabel tone="danger" icon={X} size="md">
      Offline
    </StatusLabel>
  );
}

function ServerErrors({ traffic, isStale }: { traffic: SystemMetrics["traffic"]; isStale: boolean }) {
  const { requests, serverErrors, serverErrorRate } = traffic;
  return (
    <div className={cn("flex items-center gap-5", isStale && "opacity-70")}>
      <span className={cn("flex items-center gap-3", serverErrors > 0 && "text-danger")}>
        {serverErrors > 0 && <TriangleAlert aria-hidden className="size-7" />}
        {formatShare(serverErrorRate)}
      </span>
      <Annotation>
        {requests === 0 ? "no requests" : `${formatCount(serverErrors)} of ${pluralize(requests, "request")}`}
      </Annotation>
    </div>
  );
}

function LastUpdate({ time, failure }: { time: string; failure: Error | null }) {
  return failure ? (
    <p className="flex items-start gap-2.5 text-danger">
      <TriangleAlert aria-hidden className="mt-[0.15lh] size-[0.7lh] shrink-0" />
      {`${describeError(failure).detail} These numbers are from ${time}.`}
    </p>
  ) : (
    // Changes every few seconds, which nobody wants to have read out.
    <p aria-live="off" className="tabular-nums">{`Updated at ${time}`}</p>
  );
}
