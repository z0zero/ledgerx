import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * What a state means. A declined transfer is a warning, not a danger: refusing it was correct. Danger is reserved for work
 * that was rolled back, failed checks and unexpected errors. Accent marks what is in flight, replayed or just emphasized.
 */
export type Tone = "success" | "warning" | "danger" | "accent" | "neutral";

const fills: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  accent: "bg-indigo",
  neutral: "bg-idle",
};

const colors: Record<Tone, string> = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  accent: "text-link",
  neutral: "text-muted-foreground",
};

const discSizes = { sm: "size-6", md: "size-7", lg: "size-12" };

interface StatusDiscProps {
  tone: Tone;
  icon: LucideIcon;
  /** `sm` for rows, `md` for indicators and checks, `lg` next to a headline. */
  size?: keyof typeof discSizes;
}

/** Decoration only: the text next to it has to carry the meaning. */
export function StatusDisc({ tone, icon: Icon, size = "sm" }: StatusDiscProps) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full text-background",
        fills[tone],
        discSizes[size],
      )}
    >
      <Icon className="size-[70%]" strokeWidth={3} />
    </span>
  );
}

interface OutcomeLabelProps {
  tone: Tone;
  icon: LucideIcon;
  children: ReactNode;
}

/** The first thing to read in the summary of a request or a transaction. */
export function OutcomeLabel({ tone, icon: Icon, children }: OutcomeLabelProps) {
  return (
    <p
      className={cn(
        "flex items-center gap-3.5 text-[calc(1.75rem*var(--ui-scale))]/none font-medium",
        colors[tone],
      )}
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-full border-3 border-current">
        <Icon aria-hidden className="size-7" strokeWidth={2.25} />
      </span>
      {children}
    </p>
  );
}

interface StatusLabelProps {
  tone: Tone;
  /** Without an icon the label gets a plain dot, for states that last, such as a connection. */
  icon?: LucideIcon;
  /** `sm` for rows, `md` for indicators. */
  size?: "sm" | "md";
  children: ReactNode;
}

export function StatusLabel({ tone, icon, size = "sm", children }: StatusLabelProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-3.5 align-top whitespace-nowrap",
        size === "md" && "text-lead font-medium",
        colors[tone],
      )}
    >
      {icon ? (
        <StatusDisc tone={tone} icon={icon} size={size} />
      ) : (
        <span aria-hidden className={cn("size-4 shrink-0 rounded-full", fills[tone])} />
      )}
      {children}
    </span>
  );
}
