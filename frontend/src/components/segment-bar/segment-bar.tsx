import type { CSSProperties } from "react";
import type { Tone } from "@/components/status";
import { cn } from "@/lib/utils";

export interface Segment {
  id: string;
  tone: Tone;
  label: string;
}

const colors: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  accent: "bg-indigo",
  neutral: "bg-idle",
};

/**
 * One segment per item, for example per request. Screen readers get a single image that is described by `label`. The bar stays
 * in one row until its segments would become thinner than 3px. A few segments do not fill the width, because they would look
 * like panels.
 */
export function SegmentBar({ segments, label }: { segments: Segment[]; label: string }) {
  return (
    <div className="@container">
      <div
        role="img"
        aria-label={label}
        className="grid max-w-[calc(var(--count)*--spacing(14))] grid-cols-[repeat(auto-fit,minmax(3px,1fr))] gap-[clamp(1px,25cqi/var(--count),4px)]"
        style={{ "--count": segments.length } as CSSProperties}
      >
        {segments.map((segment) => (
          <span
            key={segment.id}
            title={segment.label}
            className={cn(
              "h-14 rounded-[clamp(1px,20cqi/var(--count),3px)] forced-color-adjust-none",
              colors[segment.tone],
            )}
          />
        ))}
      </div>
    </div>
  );
}

export function SegmentLegend({ items }: { items: Segment[] }) {
  return (
    <ul className="flex flex-wrap gap-x-12 gap-y-2 text-label">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-3">
          <span
            aria-hidden
            className={cn("size-6 shrink-0 rounded-[0.25em] forced-color-adjust-none", colors[item.tone])}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
