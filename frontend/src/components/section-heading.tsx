import type { ReactNode } from "react";

interface SectionHeadingProps {
  title: string;
  /** What belongs to the section as a whole: a link, a count or a filter. */
  aside?: ReactNode;
}

export function SectionHeading({ title, aside }: SectionHeadingProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-inset">
      <h2 className="text-section font-semibold">{title}</h2>
      {aside}
    </div>
  );
}
