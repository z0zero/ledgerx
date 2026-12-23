import type { ReactNode } from "react";
import { StatusDisc } from "@/components/status";
import { Surface, SurfaceFooter, SurfaceHeader } from "@/components/surface";
import { TransferFlow } from "@/components/transfer-flow/transfer-flow";
import type { Replay } from "@/components/transfer-flow/types";
import { keyChecks } from "@/features/simulation/checks";
import { headlineOf, runningHeadline } from "@/features/simulation/headline";
import { lanesOfPreview, lanesOfRun, walletsOfPreview, walletsOfRun } from "@/features/simulation/lanes";
import { isFinished } from "@/features/simulation/outcomes";
import { useHasLasted } from "@/features/simulation/use-has-lasted";
import type { RunStatus, SimulationPreview, SimulationRun } from "@/lib/api/types";
import { cn } from "@/lib/utils";

/** Most runs are over sooner. Their plan stays until the replay takes its place. */
const SLOW_RUN_MS = 400;

/** What is known about a simulation: a plan, the same plan while it is carried out, or what was recorded about a run. */
export type SimulationState =
  | { phase: "planned"; preview: SimulationPreview }
  | {
      phase: "running";
      preview: SimulationPreview;
      /** The result that is on the screen already. It must not look like the one of the new run. */
      previous: SimulationRun | undefined;
    }
  | {
      phase: "recorded";
      run: SimulationRun;
      /** For a run that was started here and has not been watched yet. Without it the run is shown as it ended. */
      replay?: Replay;
      onWatched: () => void;
    };

interface SimulationCardProps {
  simulation: SimulationState;
  /** Title, subtitle and footer of the plan. A result brings its own. */
  title: string;
  subtitle: ReactNode;
  footer: ReactNode;
  /** Says more about a result whose headline has nothing to add. */
  resultNote?: ReactNode;
  /** The way on from a result, next to the checks. */
  resultLink: ReactNode;
  action?: ReactNode;
  /** The card that a page is about. It is more compact and has the same height in every state. */
  isFeatured?: boolean;
}

/**
 * The two wallets and what happens between them, before, during and after a run. A new result is replayed first, and what it
 * means follows. Otherwise the card would tell the end while the wallets still show the beginning.
 */
export function SimulationCard({
  simulation,
  title,
  subtitle,
  footer,
  resultNote,
  resultLink,
  action,
  isFeatured = false,
}: SimulationCardProps) {
  const replay = simulation.phase === "recorded" ? simulation.replay : undefined;
  const result = simulation.phase === "recorded" && !replay ? simulation.run : undefined;
  const isSlow = useHasLasted(simulation.phase === "running", SLOW_RUN_MS);
  // Between two results the plan would only flash.
  const previous = simulation.phase === "running" ? simulation.previous : undefined;
  const isUnderway = replay !== undefined || previous !== undefined || isSlow;
  const headline = result ? headlineOf(result) : isUnderway ? runningHeadline : undefined;
  // Next to the button, the title of the featured card would jump if it had no second line for the time of a run.
  const note = result ? (headline?.note ?? resultNote) : isFeatured && "\u00a0";
  const checked = simulation.phase === "recorded" ? simulation.run : previous;
  const isRunning = simulation.phase === "running" || result?.status === "RUNNING";
  const styles = isFeatured ? featuredStyles : plainStyles;
  return (
    <Surface glow={isFeatured} aria-busy={isRunning || undefined} className={styles.card}>
      {/* On small tablets the longest question misses its line by a few pixels, so it may reach into the padding. */}
      <div className={cn("md:max-lg:-mr-5", styles.header)}>
        <SurfaceHeader
          icon={headline && <StatusDisc tone={headline.tone} icon={headline.icon} size="lg" />}
          title={headline?.title ?? title}
          subtitle={headline ? note : subtitle}
          action={action && <div className="flex max-dock:w-full">{action}</div>}
        />
      </div>
      <div className={cn("mt-11", styles.flow)}>
        <TransferFlow {...flowOf(simulation)} replay={replay} />
      </div>
      {!checked && <SurfaceFooter className={cn(styles.footer, styles.planFooter)}>{footer}</SurfaceFooter>}
      {checked && isFinished(checked) && (
        <SurfaceFooter className={styles.footer}>
          {/* Keeps its room while it must not be seen, so nothing below the card moves. */}
          <div className="contents" style={{ visibility: result ? "visible" : "hidden" }}>
            <KeyChecks run={checked} />
            {resultLink}
          </div>
        </SurfaceFooter>
      )}
    </Surface>
  );
}

/*
 * A plan has a question in the header, a result has only a title, but a line more below the balances and, on tablets held upright,
 * in the footer. The larger room is reserved for both, so the button, the wallets, the lanes and what follows the card stay where
 * they are when the result arrives. On phones the question takes a second line. The button has its own row in every state unless
 * the window is wide enough for it to always fit next to the title.
 */
const featuredStyles = {
  card: "md:pb-7",
  header:
    "max-dock:*:content-between max-[37.25rem]:*:min-h-51 max-md:*:min-h-39.5 md:min-h-17.25 md:max-dock:*:min-h-36.25",
  flow: "md:min-h-35.25",
  footer: "md:pt-4 md:max-[54.25rem]:min-h-23.5",
  planFooter: undefined,
};
const plainStyles = {
  card: undefined,
  header:
    "max-[37.25rem]:min-h-26.25 max-md:min-h-18 md:-mt-1 md:min-h-[calc(--spacing(17.25)*(1-var(--docked)))]",
  flow: "md:mt-[calc(--spacing(6.75)+--spacing(4.25)*var(--docked))] md:min-h-[calc(--spacing(35.25)*(1-var(--docked)))]",
  footer: "md:mt-[calc(--spacing(10.75)-0.75rem*var(--docked))] md:pt-7.5 md:pb-1",
  planFooter: "md:pt-5.5 md:pb-0",
};

const flowStates = {
  RUNNING: "running",
  PASSED: "finished",
  FAILED: "finished",
  // Nobody knows what became of the requests, so they are shown as they were planned.
  INTERRUPTED: "planned",
} as const satisfies Record<RunStatus, string>;

function flowOf(simulation: SimulationState) {
  if (simulation.phase !== "recorded") {
    const { phase, preview } = simulation;
    return { ...walletsOfPreview(preview), lanes: lanesOfPreview(preview), state: phase };
  }
  const { run, onWatched } = simulation;
  return {
    ...walletsOfRun(run),
    lanes: lanesOfRun(run),
    state: flowStates[run.status],
    headline: headlineOf(run).title,
    onReplayEnd: onWatched,
  };
}

function KeyChecks({ run }: { run: SimulationRun }) {
  return (
    <ul className="flex flex-wrap gap-x-[calc(--spacing(21.75)-1.75rem*var(--docked))] gap-y-3 max-dock:gap-x-12 max-md:gap-x-10">
      {keyChecks(run).map(({ tone, icon, label }) => (
        <li key={label} className="flex items-center gap-6 max-md:gap-4">
          <StatusDisc tone={tone} icon={icon} size="md" />
          {label}
        </li>
      ))}
    </ul>
  );
}
