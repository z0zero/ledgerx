import { TriangleAlert } from "lucide-react";
import { SectionHeading } from "@/components/section-heading";
import { SegmentBar, type Segment } from "@/components/segment-bar/segment-bar";
import { fills } from "@/components/tones";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingText } from "@/features/system/pending-text";
import { Reading } from "@/features/system/reading";
import type { SystemMetrics } from "@/lib/api/types";
import { formatCount } from "@/lib/format";

type Pool = SystemMetrics["connectionPool"];

const states = [
  {
    id: "active",
    tone: "accent",
    name: "In use",
    explanation: "Working for a request right now",
  },
  {
    id: "idle",
    tone: "success",
    name: "Ready",
    explanation: "Open and free for the next request",
  },
  {
    id: "unopened",
    tone: "neutral",
    name: "Not opened",
    explanation: "Opened as soon as more are needed",
  },
] as const;

function countsOf({ active, idle, total, max }: Pool) {
  return { active, idle, unopened: max - total };
}

/** Is the database keeping up? It is not when requests have to wait for a connection. */
export function ConnectionPool({ pool }: { pool: Pool | undefined }) {
  const counts = pool && countsOf(pool);
  return (
    <section aria-label="Database connections" className="@4xl:row-span-6 @4xl:grid @4xl:grid-rows-subgrid">
      <SectionHeading
        title="Database connections"
        aside={
          <div className="text-label text-muted-foreground">
            <PendingText text={pool && `Up to ${formatCount(pool.max)}`} className="w-18" />
          </div>
        }
      />
      <div className="mx-inset pt-6 pb-3 @4xl:self-center @4xl:py-0">
        {counts ? <ConnectionBar counts={counts} /> : <Skeleton className="h-14" />}
      </div>
      <dl className="mx-inset @4xl:row-span-4 @4xl:grid @4xl:grid-rows-subgrid">
        {states.map(({ id, tone, name, explanation }) => (
          <Reading
            key={id}
            name={name}
            count={counts?.[id]}
            explanation={explanation}
            mark={
              <span
                aria-hidden
                className={`size-6 rounded-[0.25em] forced-color-adjust-none ${fills[tone]}`}
              />
            }
          />
        ))}
        <Reading
          name="Waiting"
          count={pool?.pending}
          explanation="Requests that wait for a free connection"
          mark={
            Boolean(pool?.pending) && <TriangleAlert aria-hidden className="size-6 shrink-0 text-warning" />
          }
        />
      </dl>
    </section>
  );
}

function ConnectionBar({ counts }: { counts: ReturnType<typeof countsOf> }) {
  const segments = states.flatMap(({ id, tone, name }) =>
    Array.from({ length: counts[id] }, (_, position): Segment => ({
      id: `${id}-${position}`,
      tone,
      label: name,
    })),
  );
  const label = states.map(({ id, name }) => `${name}: ${formatCount(counts[id])}`).join(", ");
  return <SegmentBar segments={segments} label={label} />;
}
