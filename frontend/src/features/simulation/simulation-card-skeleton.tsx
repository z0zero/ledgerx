import { Surface } from "@/components/surface";
import { Skeleton } from "@/components/ui/skeleton";

/*
 * The height of a card with a plan of two requests, so nothing below it moves when the plan arrives. The steps are the widths at
 * which its text takes a line less or, from 39.75rem on, its wallets stand next to each other.
 */
const featuredHeight =
  "min-h-241.25 min-[25.5rem]:min-h-233.25 min-[37.25rem]:min-h-221.75 min-[39.75rem]:min-h-125.25 md:min-h-133 min-[54.25rem]:min-h-121.5 dock:min-h-102.5";
const plainHeight =
  "min-h-209 min-[21.5rem]:min-h-191.5 min-[37.25rem]:min-h-185 min-[39.75rem]:min-h-100 md:min-h-103.5";

export function SimulationCardSkeleton({ isFeatured = false }: { isFeatured?: boolean }) {
  return (
    <Surface aria-busy className={isFeatured ? featuredHeight : plainHeight}>
      <Skeleton className="h-10 w-3/5 max-w-110" />
      <Skeleton className="mt-3 h-6 w-4/5 max-w-160" />
      <Skeleton className="mt-13 h-88 min-[39.75rem]:h-31" />
    </Surface>
  );
}
