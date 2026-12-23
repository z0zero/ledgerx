import type { ReactNode } from "react";

/**
 * Indicators in a row, with a line between neighbors. When they do not fit, they wrap. The line of whichever indicator
 * starts a row lies outside of the strip and is clipped, so it never shows up on the left edge.
 *
 * The labels have empty space above them. The negative margin lines them up with whatever else starts a page.
 */
export function KpiStrip({ children }: { children: ReactNode }) {
  return (
    <div className="-mt-1.75 overflow-x-clip md:pl-3">
      <dl className="-ml-13 flex flex-wrap gap-y-6 max-md:-ml-8">{children}</dl>
    </div>
  );
}

interface KpiProps {
  label: string;
  /** A figure, or a `StatusLabel` of size `md`. */
  children: ReactNode;
}

/** The first indicator is the headline figure. It gets a little more room, and a row of its own on phones. */
export function Kpi({ label, children }: KpiProps) {
  return (
    <div className="relative flex grow basis-0 flex-col gap-1.25 pr-5 pl-13 whitespace-nowrap before:absolute before:top-1.75 before:bottom-1.5 before:-left-px before:border-l before:border-divider first:grow-[1.22] max-md:basis-auto max-md:pr-3 max-md:pl-8 max-md:first:basis-full">
      <dt className="text-label">{label}</dt>
      <dd className="flex min-h-10.5 items-center gap-x-5 text-kpi font-semibold tabular-nums max-md:flex-wrap">
        {children}
      </dd>
    </div>
  );
}
