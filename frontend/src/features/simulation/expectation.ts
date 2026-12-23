import type { Tone } from "@/components/status";
import { walletsOfPreview } from "@/features/simulation/lanes";
import { segmentChart, type SegmentChart } from "@/features/simulation/segments";
import type { ExpectedOutcome, OutcomeCounts, SimulationPreview } from "@/lib/api/types";
import { formatCount, formatRupiah } from "@/lib/format";

/** What will happen, as far as it can be known before the run. Otherwise the chart and the balances are left out. */
interface Expectation extends SegmentChart {
  /** Why the outcome is known in advance, or why it is not. */
  basis: string;
  /** `Wallet A ends with Rp0 and Wallet B with Rp100.000.` */
  finalBalances?: string;
}

export function expectationOf(preview: SimulationPreview): Expectation {
  const { determinable, basis, counts, finalBalances } = preview.expected;
  if (!determinable || !counts) {
    return { ...segmentChart([], [], "The outcome cannot be predicted"), basis };
  }
  const groups = predictedGroups(counts);
  const segments = groups.flatMap(({ outcome, tone, word, count }) =>
    Array.from({ length: count }, (_, index) => ({ id: `${outcome}-${index + 1}`, tone, label: word })),
  );
  const legend = groups.map(({ outcome, tone, word, count }) => ({
    id: outcome,
    tone,
    label: `${formatCount(count)} ${word}`,
  }));
  return {
    ...segmentChart(segments, legend, `Expected: ${legend.map((item) => item.label).join(", ")}`),
    basis,
    finalBalances: finalBalances ? balancesSentence(preview, finalBalances) : undefined,
  };
}

const words = [
  ["completed", "completed"],
  ["declined", "declined"],
  ["replayed", "replayed"],
  ["rejected", "rejected"],
  ["blocked", "blocked"],
  ["rolledBack", "rolled back"],
] as const satisfies readonly (readonly [keyof OutcomeCounts, string])[];

interface PredictedGroup {
  outcome: string;
  tone: Tone;
  word: string;
  count: number;
}

/**
 * Nothing has succeeded or failed yet, so a prediction uses only the accent and the neutral tone. The accent marks what gets
 * through. If nothing does, it tells the second group from the first.
 */
function predictedGroups(counts: OutcomeCounts): PredictedGroup[] {
  const onlyBalanceDecides = counts.replayed + counts.rejected + counts.blocked + counts.rolledBack === 0;
  return words
    .filter(([outcome]) => counts[outcome] > 0)
    .map(([outcome, word], index) => {
      const isAccented = outcome === "completed" || (counts.completed === 0 && index > 0);
      return {
        outcome,
        tone: isAccented ? "accent" : "neutral",
        word: outcome === "completed" && onlyBalanceDecides ? "funded" : word,
        count: counts[outcome],
      };
    });
}

function balancesSentence(
  preview: SimulationPreview,
  { source, destination }: NonNullable<ExpectedOutcome["finalBalances"]>,
) {
  const wallets = walletsOfPreview(preview);
  return `${wallets.source.name} ends with ${formatRupiah(source)} and ${wallets.destination.name} with ${formatRupiah(destination)}.`;
}
