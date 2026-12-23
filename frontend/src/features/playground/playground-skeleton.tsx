import { ToolbarSkeleton } from "@/features/playground/toolbar";
import { SimulationCardSkeleton } from "@/features/simulation/simulation-card-skeleton";

export function PlaygroundSkeleton() {
  return (
    <div aria-busy>
      <ToolbarSkeleton />
      <div className="mt-9.5">
        <SimulationCardSkeleton />
      </div>
    </div>
  );
}
