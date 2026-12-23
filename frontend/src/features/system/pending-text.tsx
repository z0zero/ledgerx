import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface PendingTextProps {
  /** Undefined while it is loading. */
  text: string | undefined;
  /** The width of the skeleton. */
  className: string;
}

/** A line of text. Its skeleton stands on the baseline and leaves the height of the line alone. */
export function PendingText({ text, className }: PendingTextProps) {
  return text ?? <Skeleton className={cn("inline-block h-[0.7em]", className)} />;
}
