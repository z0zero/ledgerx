import type { ReactNode } from "react";
import { PendingText } from "@/features/system/pending-text";
import { formatCount } from "@/lib/format";

interface ReadingProps {
  name: string;
  /** Undefined while it is loading. */
  count: number | undefined;
  /** What the name means, for somebody who sees it for the first time. */
  explanation: string;
  /** Stands before the name, for example the color of the reading in a chart. */
  mark?: ReactNode;
}

/** A row in a list of counters. */
export function Reading({ name, count, explanation, mark }: ReadingProps) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] content-start items-baseline gap-x-6 border-b border-divider py-3.5">
      <dt className="flex items-baseline gap-3 text-body font-medium *:self-center">
        {mark}
        {name}
      </dt>
      <dd className="text-lead font-semibold tabular-nums">
        <PendingText text={count === undefined ? undefined : formatCount(count)} className="w-14" />
      </dd>
      <dd className="col-span-full text-label text-pretty text-muted-foreground">{explanation}</dd>
    </div>
  );
}
