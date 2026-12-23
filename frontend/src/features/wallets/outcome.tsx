import type { ReactNode } from "react";
import { Check, Minus } from "lucide-react";
import { ArrowLink } from "@/components/arrow-link";
import { StatusDisc } from "@/components/status";
import { Button } from "@/components/ui/button";
import type { Transaction, Uuid } from "@/lib/api/types";
import { formatTime } from "@/lib/format";

interface OutcomeProps {
  tone: "success" | "warning";
  title: string;
  /** Somebody has chosen another page, but has to see this first. */
  isStaying: boolean;
  children: ReactNode;
}

/** The answer of the ledger, in the place of the form that asked for it. */
export function Outcome({ tone, title, isStaying, children }: OutcomeProps) {
  return (
    <>
      <div className="flex items-center gap-4.5">
        <StatusDisc tone={tone} icon={tone === "success" ? Check : Minus} size="lg" />
        <h3
          ref={isStaying ? takeFocus : takeFreeFocus}
          tabIndex={-1}
          className="text-section font-semibold outline-none"
        >
          {title}
        </h3>
      </div>
      {children}
    </>
  );
}

/** Without it, somebody who means to pay the same amount a second time would believe that it has happened. */
export function ReplayNote({ transaction, children }: { transaction: Transaction; children?: string }) {
  return (
    <p className="mt-4 text-subtitle text-muted-foreground">
      An earlier attempt from {formatTime(transaction.createdAt)} had already gone through, so no money moved
      this time. {children}
    </p>
  );
}

interface OutcomeFooterProps {
  transactionId: Uuid;
  /** What the button says that goes on from here. */
  action: string;
  onAction: () => void;
}

export function OutcomeFooter({ transactionId, action, onAction }: OutcomeFooterProps) {
  return (
    <>
      <ArrowLink to={`/ledger?tx=${transactionId}`}>View in ledger</ArrowLink>
      <Button
        size="panel"
        onClick={({ detail: clicks }) => {
          // It stands where the form was submitted. The second click of a double click there must not take the result away.
          if (clicks < 2) {
            onAction();
          }
        }}
      >
        {action}
      </Button>
    </>
  );
}

function takeFocus(heading: HTMLElement | null) {
  heading?.focus({ preventScroll: true });
}

/**
 * The button that had the focus is gone, so now at most something around the answer has it. Whoever has moved on to the page next
 * to the panel stays there.
 */
function takeFreeFocus(heading: HTMLElement | null) {
  if (document.activeElement?.contains(heading)) {
    takeFocus(heading);
  }
}
