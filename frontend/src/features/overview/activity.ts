import {
  ArrowRightLeft,
  Coins,
  Ellipsis,
  FlaskConical,
  Minus,
  WalletMinimal,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@/components/status";
import { playgroundPath } from "@/features/simulation/playground-address";
import type { ActivityItem } from "@/lib/api/types";
import { formatRupiah, formatSignedRupiah } from "@/lib/format";

interface ActivityStatus {
  tone: Tone;
  icon: LucideIcon;
  label: string;
}

/** Undefined for a plain success, which goes without saying. Everything else must not read like one. */
const statuses: Record<NonNullable<ActivityItem["status"]>, ActivityStatus | undefined> = {
  POSTED: undefined,
  PASSED: undefined,
  DECLINED: { tone: "warning", icon: Minus, label: "Declined" },
  FAILED: { tone: "danger", icon: X, label: "Failed" },
  RUNNING: { tone: "accent", icon: Ellipsis, label: "Running" },
  INTERRUPTED: { tone: "neutral", icon: Minus, label: "Interrupted" },
};

/** The symbol, and the word that joins an event with its subject when both are read out as one sentence. */
const events: Record<ActivityItem["kind"], { icon: LucideIcon; joint: string }> = {
  WALLET_CREATED: { icon: WalletMinimal, joint: ":" },
  TOP_UP: { icon: Coins, joint: " for" },
  TRANSFER: { icon: ArrowRightLeft, joint: " from" },
  SIMULATION: { icon: FlaskConical, joint: ", simulation with" },
};

interface ActivityPresentation {
  icon: LucideIcon;
  title: string;
  joint: string;
  subject: string;
  amount?: string;
  status?: ActivityStatus;
  /** Where the details are. */
  to: string;
}

export function presentActivity(item: ActivityItem): ActivityPresentation {
  return {
    ...events[item.kind],
    title: item.title,
    subject: item.subject,
    amount: amountOf(item),
    status: item.status === null ? undefined : statuses[item.status],
    to: detailsOf(item),
  };
}

/** Only money that came in has a sign. A transfer between two own wallets does not change what the user has. */
function amountOf({ amount, flow }: ActivityItem) {
  if (amount === null) {
    return undefined;
  }
  return flow === "IN" ? formatSignedRupiah(amount, "IN") : formatRupiah(amount);
}

function detailsOf({ walletId, transactionId, simulationRunId }: ActivityItem) {
  if (simulationRunId !== null) {
    return playgroundPath({ run: simulationRunId });
  }
  return transactionId === null ? `/wallets?wallet=${walletId ?? ""}` : `/ledger?tx=${transactionId}`;
}
