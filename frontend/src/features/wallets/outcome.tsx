import type { ReactNode } from "react";
import { Check, Minus } from "lucide-react";
import { StatusDisc } from "@/components/status";

interface OutcomeProps {
  tone: "success" | "warning";
  title: string;
  children: ReactNode;
}

/** The answer of the ledger, in the place of the form that asked for it. */
export function Outcome({ tone, title, children }: OutcomeProps) {
  return (
    <>
      <div className="flex items-center gap-4.5">
        <StatusDisc tone={tone} icon={tone === "success" ? Check : Minus} size="lg" />
        <h3 ref={takeFocus} tabIndex={-1} className="text-section font-semibold outline-none">
          {title}
        </h3>
      </div>
      {children}
    </>
  );
}

/** The button that had the focus is gone now. Whoever has moved on to the page next to the panel stays there. */
function takeFocus(heading: HTMLElement | null) {
  if (document.activeElement === document.body) {
    heading?.focus({ preventScroll: true });
  }
}
