import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";

const messages = { idle: "", copied: "Copied", failed: "Copying failed" };

interface CopyButtonProps {
  value: string;
  /** What the button does, for example `Copy request ID`. */
  label: string;
}

/** As small as its icon, so it fits into any row. The area that reacts to a press is larger. */
export function CopyButton({ value, label }: CopyButtonProps) {
  const [state, setState] = useState<keyof typeof messages>("idle");

  useEffect(() => {
    if (state === "idle") {
      return;
    }
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      // Browsers only offer the clipboard on HTTPS and localhost, and only with permission.
      setState("failed");
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={() => void copy()}
        className="relative shrink-0 rounded-sm transition-colors duration-150 after:absolute after:top-1/2 after:left-1/2 after:size-touch after:-translate-1/2 hover:text-link"
      >
        {state === "idle" && <Copy aria-hidden className="size-6" strokeWidth={1.75} />}
        {state === "copied" && <Check aria-hidden className="size-6 text-success" />}
        {state === "failed" && <X aria-hidden className="size-6 text-danger" />}
      </button>
      <span role="status" className="sr-only">
        {messages[state]}
      </span>
    </>
  );
}
