import { WalletMinimal } from "lucide-react";
import { useState, type CSSProperties } from "react";
import styles from "@/components/transfer-flow/transfer-flow.module.css";
import { TransferLane } from "@/components/transfer-flow/transfer-lane";
import type { FlowLane, FlowWallet, Replay } from "@/components/transfer-flow/types";
import { useReplay } from "@/components/transfer-flow/use-replay";
import { balanceText, laneText, resultText } from "@/components/transfer-flow/words";
import { cn } from "@/lib/utils";

type FlowState = "planned" | "running" | "finished";

interface TransferFlowProps {
  source: FlowWallet;
  destination: FlowWallet;
  lanes: FlowLane[];
  state: FlowState;
  /**
   * Plays the way to the final state once. Without it a finished run is shown as it ended. Another run is played after the flow
   * was in a different state, or with a new `key`.
   */
  replay?: Replay;
  onReplayEnd?: () => void;
  /** What the run has shown. Announced first, because lanes and balances do not tell whether they are as they should be. */
  headline?: string;
}

const listNames = { planned: "Planned requests", running: "Requests in progress", finished: "Requests" };

/**
 * What happens between two wallets: the plan, the requests on their way and the outcome of each of them. Tells screen readers
 * how a run ended, so pages do not have to announce it again.
 */
export function TransferFlow({
  source,
  destination,
  lanes,
  state,
  replay,
  onReplayEnd,
  headline,
}: TransferFlowProps) {
  const played = state === "finished" ? replay : undefined;
  const { stage, reachedMs } = useReplay(played, onReplayEnd);
  const isPlaying = reachedMs !== Number.POSITIVE_INFINITY;
  const latest = played?.balances.findLast(({ atMs }) => atMs <= reachedMs);
  const widest = Math.max(reservedWidth(source), reservedWidth(destination));

  // A run that was over before it came on the screen is no news. That includes one that comes back after a plan.
  const [isNews, setIsNews] = useState(false);
  const wasWatched = state === "running" || (state === "finished" && (isNews || played !== undefined));
  if (isNews !== wasWatched) {
    setIsNews(wasWatched);
  }

  return (
    <div className={styles.container}>
      <div
        ref={stage}
        className={styles.flow}
        data-state={state}
        style={{ "--widest": widest } as CSSProperties}
      >
        <WalletBlock
          wallet={source}
          balance={isPlaying ? (latest?.source ?? source.before ?? source.balance) : source.balance}
          isReplayed={latest !== undefined}
          state={state}
        />
        <ul className={styles.lanes} aria-label={listNames[state]}>
          {lanes.map((lane) => {
            const events = isPlaying ? (played?.events.filter(({ laneId }) => laneId === lane.id) ?? []) : [];
            const [first] = events;
            const decided = first ? events.filter(({ atMs }) => atMs <= reachedMs).length : lane.count;
            return (
              <TransferLane
                key={lane.id}
                lane={lane}
                decided={decided}
                timing={first && { startMs: first.startedMs, arrivalMs: first.atMs }}
                text={laneText(lane, decided, source, destination)}
              />
            );
          })}
        </ul>
        <WalletBlock
          wallet={destination}
          balance={
            isPlaying
              ? (latest?.destination ?? destination.before ?? destination.balance)
              : destination.balance
          }
          isReplayed={latest !== undefined}
          state={state}
        />
      </div>
      <p role="status" className="sr-only">
        {isNews && state === "finished" && !isPlaying && resultText(lanes, source, destination, headline)}
      </p>
    </div>
  );
}

interface WalletBlockProps {
  wallet: FlowWallet;
  /** The balance at this moment, which is not the final one while a run is replayed. */
  balance: number;
  /** Whether a transfer has been posted in the replay so far. */
  isReplayed: boolean;
  state: FlowState;
}

function WalletBlock({ wallet, balance, isReplayed, state }: WalletBlockProps) {
  const { name, owner, before } = wallet;
  return (
    <div className={styles.wallet} style={{ "--reserved": reservedWidth(wallet) } as CSSProperties}>
      <div className={styles.identity}>
        <WalletMinimal aria-hidden strokeWidth={1.75} className={styles.icon} />
        <div>
          <p>{name}</p>
          {owner && <p className={styles.owner}>{owner}</p>}
        </div>
      </div>
      {/* The key makes every new balance light up, not only the first one. */}
      <p key={balance} className={cn(styles.balance, isReplayed && balance !== before && styles.step)}>
        {balanceText(balance)}
      </p>
      {/* The line is there from the start of a run, so the result does not push anything aside. */}
      {state !== "planned" && (
        <p className={styles.before}>{before !== undefined && `Before ${balanceText(before)}`}</p>
      )}
    </div>
  );
}

/** The width of a balance as a multiple of its font size, measured in Geist at the weight of the balances. */
function widthOf(balance: number) {
  const text = balanceText(balance);
  const separators = text.split(".").length - 1;
  return (text.length - separators) * 0.645 + separators * 0.23;
}

function reservedWidth({ balance, before = 0 }: FlowWallet) {
  return Math.max(widthOf(balance), widthOf(before));
}
