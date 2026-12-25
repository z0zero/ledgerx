import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Stands in for content that is loading. Give it the size of that content, so nothing moves when it arrives. */
function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return <div aria-hidden className={cn("animate-pulse rounded-control bg-border", className)} {...props} />;
}

export { Skeleton };
