import type { ReactNode } from "react";
import { SectionHeading } from "@/components/section-heading";
import { SegmentLegend } from "@/components/segment-bar/segment-bar";
import { PendingText } from "@/features/system/pending-text";
import { formatRate } from "@/features/system/throughput";
import { ThroughputChart, ThroughputChartSkeleton } from "@/features/system/throughput-chart";
import type { SystemMetrics } from "@/lib/api/types";
import { formatCount, formatDuration, pluralize } from "@/lib/format";

const percentiles = [
  { id: "p50", share: "50%" },
  { id: "p95", share: "95%" },
  { id: "p99", share: "99%" },
] as const;

/** Is it fast, and how much is going on? */
export function Traffic({ metrics }: { metrics: SystemMetrics | undefined }) {
  const traffic = metrics?.traffic;
  return (
    <section aria-label="Traffic">
      <SectionHeading
        title="Traffic"
        aside={
          <div className="text-label text-muted-foreground">
            <PendingText
              text={traffic && `Last ${pluralize(traffic.windowSeconds / 60, "minute")}`}
              className="w-34"
            />
          </div>
        }
      />
      <div className="mx-inset">
        <dl className="mt-5 grid gap-x-6 gap-y-5 @xs:grid-cols-2 @4xl:grid-cols-4">
          <Figure label="Requests" hint={traffic && `${formatRate(traffic.requestsPerSecond)} per second`}>
            <PendingText text={traffic && formatCount(traffic.requests)} className="w-34" />
          </Figure>
          {percentiles.map(({ id, share }) => (
            <Figure key={id} label={`${share} answered within`} hint={id}>
              <Latency milliseconds={traffic?.latencyMs[id]} />
            </Figure>
          ))}
        </dl>
        <div className="mt-8">
          {metrics ? (
            <ThroughputChart traffic={metrics.traffic} until={metrics.collectedAt} />
          ) : (
            <ThroughputChartSkeleton />
          )}
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-12 gap-y-3 text-label">
          <SegmentLegend
            items={[
              { id: "requests", tone: "accent", label: "Requests" },
              { id: "errors", tone: "danger", label: "Server errors" },
            ]}
          />
          <div className="text-muted-foreground">
            <PendingText
              text={
                traffic &&
                `${pluralize(traffic.injectedFaults, "simulated fault")}, not included in the errors`
              }
              className="w-96"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function Figure({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-label text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lead font-semibold tabular-nums">
        {children}
        {hint && <span className="ml-2.5 text-small font-normal text-subtle-foreground">{hint}</span>}
      </dd>
    </div>
  );
}

/** Null without requests, undefined while it is loading. */
function Latency({ milliseconds }: { milliseconds: number | null | undefined }) {
  if (milliseconds === null) {
    return (
      <>
        <span aria-hidden>–</span>
        <span className="sr-only">Not measured</span>
      </>
    );
  }
  return (
    <PendingText
      text={milliseconds === undefined ? undefined : formatDuration(milliseconds)}
      className="w-20"
    />
  );
}
