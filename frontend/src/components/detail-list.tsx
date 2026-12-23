import type { ReactNode } from "react";

export function DetailList({ children }: { children: ReactNode }) {
  return <dl>{children}</dl>;
}

/** Label on the left, value on the right. Long identifiers break instead of pushing the label away. */
export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11.5 items-center justify-between gap-6 border-b border-divider py-2 text-label touch:min-h-touch">
      <dt className="shrink-0">{label}</dt>
      <dd className="flex min-w-0 items-center gap-4.5 text-right wrap-anywhere tabular-nums">{children}</dd>
    </div>
  );
}
