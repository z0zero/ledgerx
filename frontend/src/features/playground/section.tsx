import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A part of the page below the card. */
export function Section({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("mt-[calc(--spacing(11.5)-0.5rem*var(--docked))] scroll-mt-6", className)}
      {...props}
    />
  );
}
