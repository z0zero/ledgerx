import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { ArrowLink } from "@/components/arrow-link";
import { ErrorState } from "@/components/states";
import { scenarioSlug } from "@/features/simulation/configuration";
import { declineNote } from "@/features/simulation/headline";
import { playgroundPath } from "@/features/simulation/playground-address";
import { replayOf } from "@/features/simulation/replay";
import { RunButton } from "@/features/simulation/run-button";
import { SimulationCard, type SimulationState } from "@/features/simulation/simulation-card";
import { SimulationCardSkeleton } from "@/features/simulation/simulation-card-skeleton";
import { describeError } from "@/lib/api/client";
import { useRunSimulation } from "@/lib/api/mutations";
import { scenariosQuery, simulationPreviewQuery } from "@/lib/api/queries";
import type { SimulationPreview, SimulationRequest, SimulationRun } from "@/lib/api/types";

/** Everything that is left out gets the default of the server. */
const featured: SimulationRequest = { scenario: "CONCURRENT_TRANSFERS", config: {} };

/** One experiment to try right away. The result takes the place of the plan. */
export function FeaturedSimulation() {
  const scenarios = useQuery(scenariosQuery());
  const preview = useQuery(simulationPreviewQuery(featured));
  const simulation = useRunSimulation();
  // Comes back when a repetition is refused.
  const [previous, setPrevious] = useState<SimulationRun>();
  const [watched, setWatched] = useState<SimulationRun>();
  const run = simulation.data ?? previous;
  const replay = run && run === simulation.data && run !== watched ? replayOf(run) : undefined;

  function start() {
    setPrevious(run);
    simulation.mutate(featured);
  }

  function currentState(plan: SimulationPreview): SimulationState {
    if (simulation.isPending) {
      return { phase: "running", preview: plan, previous };
    }
    return run
      ? { phase: "recorded", run, replay, onWatched: () => setWatched(run) }
      : { phase: "planned", preview: plan };
  }

  function reload() {
    void scenarios.refetch();
    void preview.refetch();
  }

  const scenario = scenarios.data?.scenarios.find(({ id }) => id === featured.scenario);
  if (!scenario || !preview.data) {
    const error = scenarios.error ?? preview.error;
    return error ? (
      <ErrorState {...describeError(error)} onRetry={reload} />
    ) : (
      <SimulationCardSkeleton isFeatured />
    );
  }
  return (
    <div className="grid gap-6">
      {simulation.error && <ErrorState {...describeError(simulation.error)} onRetry={start} />}
      <SimulationCard
        isFeatured
        simulation={currentState(preview.data)}
        title={scenario.title}
        subtitle={scenario.question}
        action={
          <RunButton
            isRepetition={(replay ? previous : run) !== undefined}
            pending={simulation.isPending || replay !== undefined}
            onClick={start}
          />
        }
        footer={
          <>
            <p className="flex items-center gap-6 text-muted-foreground max-md:gap-4">
              <RefreshCw aria-hidden className="size-6.5 shrink-0" strokeWidth={1.75} />
              Each run starts with fresh demo wallets.
            </p>
            <ArrowLink to={playgroundPath()}>Explore all scenarios</ArrowLink>
          </>
        }
        resultNote={run && declineNote(run)}
        resultLink={
          <ArrowLink to={playgroundPath({ scenario: scenarioSlug(featured.scenario), run: run?.id })}>
            Open in Playground
          </ArrowLink>
        }
      />
    </div>
  );
}
