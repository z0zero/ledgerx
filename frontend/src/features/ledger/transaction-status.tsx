import { Check, Minus } from "lucide-react";
import { OutcomeLabel, StatusLabel } from "@/components/status";
import type { TransactionStatus } from "@/lib/api/types";

/** Declining a transfer was the correct decision, so it is a warning and not an error. */
const presentations = {
  POSTED: { tone: "success", icon: Check, children: "Posted" },
  DECLINED: { tone: "warning", icon: Minus, children: "Declined" },
} as const satisfies Record<TransactionStatus, object>;

/** For rows. */
export function TransactionStatusLabel({ status }: { status: TransactionStatus }) {
  return <StatusLabel {...presentations[status]} />;
}

/** For the details of a transaction. */
export function TransactionOutcome({ status }: { status: TransactionStatus }) {
  return <OutcomeLabel {...presentations[status]} />;
}
