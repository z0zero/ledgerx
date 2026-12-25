import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";

/** Says above the button of a form why nothing came of it. What is wrong with a single field is said at that field. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex w-full gap-2.5 text-small text-danger">
      <CircleAlert aria-hidden className="mt-0.75 size-5 shrink-0" />
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </div>
  );
}
