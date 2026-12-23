import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { RunButton } from "@/features/simulation/run-button";
import type { Scenario, ScenarioId } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const rowStyles =
  "flex flex-wrap items-center gap-x-6.5 gap-y-4 pr-0.5 pl-2.5 max-md:gap-y-3 max-md:px-0 dock:flex-nowrap";
// Where the two buttons break must not depend on the label of the second one, or the page jumps when a run starts.
const actionStyles =
  "flex flex-wrap gap-x-4 gap-y-3 max-dock:w-full max-md:*:grow max-md:*:px-4 max-[22.5rem]:*:w-full dock:ml-auto";

interface ToolbarProps {
  scenarios: Scenario[];
  scenario: Scenario;
  /** The configuration in a few words. */
  summary: string | undefined;
  hasResult: boolean;
  isRunning: boolean;
  isConfiguring: boolean;
  isInspecting: boolean;
  onChooseScenario: (id: ScenarioId) => void;
  onToggleConfiguration: () => void;
  onRun: () => void;
}

/** Next to a docked panel there is no room for everything, so what the panel offers itself is left out. */
export function Toolbar({
  scenarios,
  scenario,
  summary,
  hasResult,
  isRunning,
  isConfiguring,
  isInspecting,
  onChooseScenario,
  onToggleConfiguration,
  onRun,
}: ToolbarProps) {
  return (
    <div className={rowStyles}>
      <Select
        value={scenario.id}
        onValueChange={(id: ScenarioId) => onChooseScenario(id)}
        disabled={isRunning}
      >
        <SelectTrigger
          aria-label="Scenario"
          // Most runs are over before a change of the color would be more than a flicker.
          className="shrink-0 disabled:opacity-100 md:w-[calc(--spacing(81.75)-1.25rem*var(--docked))]"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {scenarios.map(({ id, title }) => (
            <SelectItem key={id} value={id}>
              {title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {summary && (
        // The text moves to a second line that nobody sees when it does not fit next to the other controls.
        <div
          className={cn(
            "flex h-13 min-w-0 flex-wrap overflow-hidden max-md:h-auto dock:flex-1",
            isConfiguring && "dock:hidden",
          )}
        >
          <span className="h-full" />
          <p className="flex h-full items-center border-divider whitespace-nowrap md:border-l md:pl-6.5">
            {summary}
          </p>
        </div>
      )}
      <div className={actionStyles}>
        <Button
          variant="outline"
          aria-expanded={isConfiguring}
          // Not disabled, because it gets the focus back when a run is started from the panel.
          aria-disabled={isRunning || undefined}
          onClick={isRunning ? undefined : onToggleConfiguration}
          className={cn(isInspecting && "dock:hidden")}
        >
          <SlidersHorizontal aria-hidden />
          Configure
        </Button>
        <RunButton
          isRepetition={hasResult}
          pending={isRunning}
          onClick={onRun}
          className={cn(isConfiguring && "dock:hidden")}
        />
      </div>
    </div>
  );
}

/** Wraps in the same places. */
export function ToolbarSkeleton() {
  return (
    <div className={rowStyles}>
      <Skeleton className="h-14 w-full md:w-81.75" />
      <Skeleton className="h-6 w-50 max-md:h-lh" />
      <div className={actionStyles}>
        <Skeleton className="h-14 w-43 md:w-45" />
        <Skeleton className="h-14 w-55 md:w-60" />
      </div>
    </div>
  );
}
