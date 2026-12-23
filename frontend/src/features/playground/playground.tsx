import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router";
import { ArrowLink } from "@/components/arrow-link";
import { ErrorState } from "@/components/states";
import { StatusLabel } from "@/components/status";
import { ConfigurationPanel } from "@/features/playground/configuration-panel";
import { ExpectedOutcome } from "@/features/playground/expected-outcome";
import { ExpectedVersusActual } from "@/features/playground/expected-versus-actual";
import { fieldErrorsOf } from "@/features/playground/field-errors";
import { RequestDetails } from "@/features/playground/request-details";
import { RequestInspector } from "@/features/playground/request-inspector";
import { Toolbar } from "@/features/playground/toolbar";
import { usePlan } from "@/features/playground/use-plan";
import {
  configurationSummary,
  hasErrors,
  isDefault,
  previewSubtitle,
  scenarioSlug,
  simulationRequest,
  validateConfiguration,
} from "@/features/simulation/configuration";
import { isFinished } from "@/features/simulation/outcomes";
import { playgroundPath, type PlaygroundAddress } from "@/features/simulation/playground-address";
import { replayOf } from "@/features/simulation/replay";
import { SimulationCard, type SimulationState } from "@/features/simulation/simulation-card";
import { SimulationCardSkeleton } from "@/features/simulation/simulation-card-skeleton";
import { useHasLasted } from "@/features/simulation/use-has-lasted";
import { describeError } from "@/lib/api/client";
import { useRunSimulation } from "@/lib/api/mutations";
import type {
  Scenario,
  ScenarioId,
  SimulationConfig,
  SimulationPreview,
  SimulationRun,
  Uuid,
} from "@/lib/api/types";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

/** An amount is often wrong for a moment while somebody types it. Only what stays wrong is worth a message. */
const PATIENCE_MS = 1_000;

/** A changed configuration. It takes the place of the defaults or of the configuration of a run. */
interface Draft {
  scenario: ScenarioId;
  /** What the inputs show. */
  values: SimulationConfig;
  /** The last values that could be sent. */
  valid: SimulationConfig;
}

interface PlaygroundProps {
  scenarios: Scenario[];
  scenario: Scenario;
  /** The run in the address. Without one there is only a plan. */
  run: SimulationRun | undefined;
  /** Why the run in the address is missing. */
  runError: Error | null;
  onReloadRun: () => void;
  /** The sequence of the request whose details are open. */
  selected: number | undefined;
}

/** Choose an experiment, change it, run it and look into every request of the result. */
export function Playground({ scenarios, scenario, run, runError, onReloadRun, selected }: PlaygroundProps) {
  const navigate = useNavigate();
  const simulation = useRunSimulation();
  const [draft, setDraft] = useState<Draft>();
  /** `checked` after an attempt to run something invalid. From then on every change is checked at once. */
  const [panel, setPanel] = useState<"closed" | "open" | "checked">("closed");
  const [previous, setPrevious] = useState<SimulationRun>();
  const [watchedRun, setWatchedRun] = useState<Uuid>();

  const isNew = run !== undefined && run.id === simulation.data?.id && run.id !== watchedRun;
  const replay = isNew ? replayOf(run) : undefined;
  const isUnderway = simulation.isPending || replay !== undefined;
  // The details would tell the end of the replay, so what was on the page before stays until it is over.
  const detailed = replay ? previous : run;
  const inspected = detailed?.requests.find(({ sequence }) => sequence === selected);

  const original = run?.config ?? scenario.defaults;
  const { values, valid } =
    !run && draft?.scenario === scenario.id ? draft : { values: original, valid: original };
  const isConfiguring = panel !== "closed" && !inspected;

  const plan = usePlan(valid, scenario, isConfiguring);
  const mistakes = validateConfiguration(values, scenario);
  const isStuck = useHasLasted(hasErrors(mistakes), PATIENCE_MS);
  const refusals = { ...plan.refusals, ...fieldErrorsOf(simulation.error, scenario) };
  const errors = { ...(isStuck || panel === "checked" ? mistakes : {}), ...refusals };

  /** At once. Otherwise somebody quick could run the scenario that was chosen before. */
  function open(address: PlaygroundAddress) {
    void navigate(playgroundPath({ scenario: scenarioSlug(scenario.id), ...address }), { flushSync: true });
  }

  function chooseScenario(id: ScenarioId) {
    simulation.reset();
    open({ scenario: scenarioSlug(id) });
  }

  function inspect(sequence: number | undefined) {
    setPanel("closed");
    open({ run: run?.id, request: sequence });
  }

  function configure(next: SimulationConfig) {
    const isValid = !hasErrors(validateConfiguration(next, scenario));
    simulation.reset();
    // Together, because the inputs would jump back for a moment if the run left the address any later than the draft appears.
    flushSync(() => {
      setDraft({ scenario: scenario.id, values: next, valid: isValid ? next : valid });
      if (run) {
        open({});
      }
    });
  }

  function closeConfiguration() {
    setPanel("closed");
    if (hasErrors(mistakes)) {
      configure(valid);
    }
  }

  function start() {
    const startedAt = window.location.href;
    setPrevious(run);
    setPanel("closed");
    simulation.mutate(simulationRequest(valid, scenario), {
      onSuccess: ({ id }) => {
        // Whoever has moved on in the meantime stays there.
        if (window.location.href === startedAt) {
          open({ run: id, request: inspected?.sequence });
        }
      },
      onError: (error) => {
        if (hasErrors(fieldErrorsOf(error, scenario))) {
          setPanel("open");
        }
      },
    });
  }

  function currentState(): SimulationState | undefined {
    if (simulation.isPending && plan.preview) {
      return { phase: "running", preview: plan.preview, previous: run };
    }
    if (run) {
      return { phase: "recorded", run, replay, onWatched: () => setWatchedRun(run.id) };
    }
    return plan.preview && { phase: "planned", preview: plan.preview };
  }

  const state = currentState();
  const failure = run ? null : (runError ?? plan.error);
  return (
    <>
      <Toolbar
        scenarios={scenarios}
        scenario={scenario}
        summary={plan.preview && configurationSummary(plan.preview)}
        hasResult={detailed !== undefined}
        isRunning={isUnderway || run?.status === "RUNNING"}
        isConfiguring={isConfiguring}
        isInspecting={inspected !== undefined}
        onChooseScenario={chooseScenario}
        onToggleConfiguration={isConfiguring ? closeConfiguration : () => setPanel("open")}
        onRun={start}
      />

      <div className="mt-9.5 grid gap-6">
        {simulation.error && !hasErrors(refusals) && (
          <ErrorState {...describeError(simulation.error)} onRetry={start} />
        )}
        {failure && <ErrorState {...describeError(failure)} onRetry={runError ? onReloadRun : plan.retry} />}
        {!failure && !state && <SimulationCardSkeleton />}
        {!failure && state && (
          <SimulationCard
            simulation={state}
            title="Transfer preview"
            subtitle={plan.preview && subtitleOf(plan.preview, scenarios, isConfiguring)}
            action={
              state.phase === "planned" &&
              hasErrors(errors) && (
                <StatusLabel tone="warning" icon={TriangleAlert}>
                  Last valid configuration
                </StatusLabel>
              )
            }
            footer={
              <>
                <span className="text-lead">Total requested</span>
                <span className="text-lead tabular-nums">
                  {plan.preview && formatRupiah(plan.preview.totalRequested)}
                </span>
              </>
            }
            resultLink={<ArrowLink to={`/ledger?run=${run?.id ?? ""}`}>View ledger</ArrowLink>}
          />
        )}
      </div>

      {!failure && !detailed && plan.preview && <ExpectedOutcome preview={plan.preview} />}
      {detailed && isFinished(detailed) && (
        <div inert={isUnderway} className={cn("transition-opacity duration-150", isUnderway && "opacity-50")}>
          <RequestDetails run={detailed} selected={inspected?.sequence} onSelect={inspect} />
          <ExpectedVersusActual run={detailed} />
        </div>
      )}

      {isConfiguring && (
        <ConfigurationPanel
          scenario={scenario}
          values={values}
          errors={errors}
          onChange={configure}
          onSubmit={hasErrors(mistakes) ? () => setPanel("checked") : start}
          onClose={closeConfiguration}
        />
      )}
      {detailed && inspected && (
        <RequestInspector request={inspected} run={detailed} onClose={() => inspect(undefined)} />
      )}
    </>
  );
}

/** The question of the scenario, as long as the plan is the one that the question is about. */
function subtitleOf(preview: SimulationPreview, scenarios: Scenario[], isConfiguring: boolean) {
  const scenario = scenarios.find(({ id }) => id === preview.scenario);
  return scenario && !isConfiguring && isDefault(preview.config, scenario)
    ? scenario.question
    : previewSubtitle(preview);
}
