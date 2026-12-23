import { Check, Minus } from "lucide-react";
import { StatusLabel } from "@/components/status";
import type { TransactionStatus } from "@/lib/api/types";

interface TransactionStatusLabelProps {
  status: TransactionStatus;
  /** `sm` for rows, `md` for details. */
  size?: "sm" | "md";
}

/** Declining a transfer was the correct decision, so it is a warning and not an error. */
export function TransactionStatusLabel({ status, size }: TransactionStatusLabelProps) {
  return status === "POSTED" ? (
    <StatusLabel tone="success" icon={Check} size={size}>
      Posted
    </StatusLabel>
  ) : (
    <StatusLabel tone="warning" icon={Minus} size={size}>
      Declined
    </StatusLabel>
  );
}
