import { Surface } from "@/components/surface";
import { Skeleton } from "@/components/ui/skeleton";

/** Has the height of a card with a plan of two requests, so nothing below it moves when the plan arrives. */
export function SimulationCardSkeleton({ isFeatured = false }: { isFeatured?: boolean }) {
  return (
    <Surface
      aria-busy
      className={
        isFeatured ? "min-h-218.5 md:min-h-133 lg:min-h-121.5 dock:min-h-102.5" : "min-h-174.5 md:min-h-103.5"
      }
    >
      <Skeleton className="h-10 w-3/5 max-w-110" />
      <Skeleton className="mt-3 h-6 w-4/5 max-w-160" />
      <Skeleton className="mt-13 h-31 max-md:h-88" />
    </Surface>
  );
}
