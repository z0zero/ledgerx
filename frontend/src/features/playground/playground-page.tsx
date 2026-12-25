import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/states";
import { Unavailable } from "@/components/unavailable";
import { Playground } from "@/features/playground/playground";
import { PlaygroundSkeleton } from "@/features/playground/playground-skeleton";
import { scenarioOfSlug } from "@/features/simulation/configuration";
import { playgroundPath, readAddress } from "@/features/simulation/playground-address";
import { describeError, hasCode } from "@/lib/api/client";
import { scenariosQuery, simulationRunQuery } from "@/lib/api/queries";

export function Component() {
  return (
    <>
      <PageHeader title="Transaction Playground" />
      <AddressedPlayground />
    </>
  );
}

/** Loads what the address refers to. */
function AddressedPlayground() {
  const [params] = useSearchParams();
  const address = readAddress(params);
  const scenarios = useQuery(scenariosQuery());
  const run = useQuery({ ...simulationRunQuery(address.run ?? ""), enabled: address.run !== undefined });

  if (hasCode(run.error, "SIMULATION_NOT_FOUND")) {
    return <Unavailable what="simulation run" to={playgroundPath({ scenario: address.scenario })} />;
  }
  if (scenarios.isError && !scenarios.data) {
    return <ErrorState {...describeError(scenarios.error)} onRetry={() => void scenarios.refetch()} />;
  }
  const all = scenarios.data?.scenarios ?? [];
  const scenario =
    all.find(({ id }) => id === run.data?.scenario) ??
    scenarioOfSlug(address.scenario ?? null, all) ??
    all[0];
  if (!scenario || run.isLoading) {
    return <PlaygroundSkeleton />;
  }
  return (
    <Playground
      scenarios={all}
      scenario={scenario}
      run={run.data}
      runError={run.error}
      onReloadRun={() => void run.refetch()}
      selected={address.request}
    />
  );
}
