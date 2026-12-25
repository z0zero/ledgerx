import { useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingText } from "@/features/system/pending-text";
import { busiestStep, describeStep, moveByKey, summarize, type Step } from "@/features/system/throughput";
import type { Instant, SystemMetrics } from "@/lib/api/types";
import { formatClock, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ThroughputChartProps {
  traffic: SystemMetrics["traffic"];
  /** When the numbers were collected, which is where the chart ends. */
  until: Instant;
}

/** One bar for every few seconds. Pointing at a bar or moving to it with the arrow keys shows its value. */
export function ThroughputChart({ traffic: { series, windowSeconds }, until }: ThroughputChartProps) {
  // The time and not the position, because the bars move on while somebody looks at one of them.
  const [selectedAt, setSelectedAt] = useState<Instant>();
  const secondsPerStep = windowSeconds / series.length;
  const busiest = busiestStep(series);
  const selected = series.findIndex((step) => step.at === selectedAt);
  const selectedStep = series[selected];
  return (
    <ChartFrame
      value={
        selectedStep ? (
          <StepValue step={selectedStep} position={(selected + 0.5) / series.length} />
        ) : (
          busiest && (
            <p className="text-muted-foreground">
              {`Peak: ${pluralize(busiest.requests, "request")} in ${secondsPerStep} s`}
            </p>
          )
        )
      }
      start={series[0] && formatClock(series[0].at)}
      end={formatClock(until)}
    >
      {busiest ? (
        <Bars
          series={series}
          most={busiest.requests}
          selected={selected}
          onSelect={setSelectedAt}
          summary={summarize(series, secondsPerStep)}
        />
      ) : (
        <p className="grid h-44 place-items-center border-b border-divider text-center text-label text-muted-foreground">
          {`No requests in the last ${pluralize(windowSeconds / 60, "minute")}, so there is nothing to measure.`}
        </p>
      )}
    </ChartFrame>
  );
}

export function ThroughputChartSkeleton() {
  return (
    <ChartFrame value={<PendingText text={undefined} className="w-52" />}>
      <Skeleton className="h-44" />
    </ChartFrame>
  );
}

interface ChartFrameProps {
  /** Above the bars. */
  value: ReactNode;
  /** The ends of the time axis. */
  start?: string;
  end?: string;
  children: ReactNode;
}

/** Has the same size with bars, without any and while they are loading. */
function ChartFrame({ value, start, end, children }: ChartFrameProps) {
  return (
    <div className="text-small tabular-nums">
      <div className="mb-2 h-[1lh]">{value}</div>
      {children}
      <div className="mt-2 flex h-[1lh] justify-between text-muted-foreground">
        <span>{start}</span>
        <span>{end}</span>
      </div>
    </div>
  );
}

function percent(share: number) {
  return `${share * 100}%`;
}

/** Stays above its bar, but never leaves the chart at either end. */
function StepValue({ step, position }: { step: Step; position: number }) {
  return (
    <p
      className="relative w-max"
      style={{ left: percent(position), transform: `translateX(${percent(-position)})` }}
    >
      <span className="font-medium">
        {pluralize(step.requests, "request")}
        {step.serverErrors > 0 && `, ${pluralize(step.serverErrors, "server error")}`}
      </span>
      <span className="ml-3 text-muted-foreground">{formatClock(step.at)}</span>
    </p>
  );
}

interface BarsProps {
  series: Step[];
  /** The number of requests that fills the height. */
  most: number;
  /** The position of the selected bar, -1 without one. */
  selected: number;
  onSelect: (at: Instant | undefined) => void;
  summary: string;
}

function Bars({ series, most, selected, onSelect, summary }: BarsProps) {
  const summaryId = useId();
  // Without a selection the keys start at the newest bar.
  const current = selected === -1 ? series.length - 1 : selected;
  const currentStep = series[current];

  function selectPointed({ clientX, currentTarget }: PointerEvent) {
    const { left, width } = currentTarget.getBoundingClientRect();
    onSelect(series[Math.floor(((clientX - left) / width) * series.length)]?.at);
  }

  function selectByKey(event: KeyboardEvent) {
    const next = moveByKey(event.key, current, series.length);
    if (next !== undefined) {
      event.preventDefault();
      onSelect(series[next]?.at);
    }
  }

  return (
    <>
      <div
        role="slider"
        aria-label="Requests over time"
        aria-describedby={summaryId}
        aria-valuemin={0}
        aria-valuemax={series.length - 1}
        aria-valuenow={current}
        aria-valuetext={currentStep && describeStep(currentStep)}
        tabIndex={0}
        onKeyDown={selectByKey}
        onFocus={() => onSelect(currentStep?.at)}
        onBlur={() => onSelect(undefined)}
        onPointerDown={selectPointed}
        onPointerMove={selectPointed}
        onPointerLeave={({ pointerType }) => {
          // A finger is lifted before anybody can read the value.
          if (pointerType === "mouse") {
            onSelect(undefined);
          }
        }}
        className="@container flex h-44 touch-pan-y border-b border-divider outline-offset-4"
      >
        {series.map((step, index) => (
          <Bar key={step.at} step={step} most={most} isSelected={index === selected} />
        ))}
      </div>
      <p id={summaryId} className="sr-only">
        {summary}
      </p>
    </>
  );
}

/** Server errors are at the foot, where bars of different heights can be compared. */
function Bar({ step, most, isSelected }: { step: Step; most: number; isSelected: boolean }) {
  const { requests, serverErrors } = step;
  return (
    <span
      className={cn(
        "flex h-full flex-1 flex-col justify-end px-[clamp(0.5px,0.14cqi,1.5px)] forced-color-adjust-none",
        isSelected && "bg-highlight",
      )}
    >
      {requests > 0 && (
        <span
          className="flex min-h-0.75 flex-col justify-end gap-0.5 *:first:rounded-t-[clamp(1px,0.36cqi,4px)]"
          style={{ height: percent(requests / most) }}
        >
          {requests > serverErrors && <span className="grow bg-indigo" />}
          {serverErrors > 0 && (
            <span className="min-h-0.75 bg-danger" style={{ height: percent(serverErrors / requests) }} />
          )}
        </span>
      )}
    </span>
  );
}
