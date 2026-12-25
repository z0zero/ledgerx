import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SurfaceProps extends ComponentProps<"section"> {
  /** The soft light that marks the one featured card. */
  glow?: boolean;
}

export function Surface({ glow = false, className, ...props }: SurfaceProps) {
  return (
    <section
      className={cn(
        "rounded-card border bg-card p-6.5 md:p-card",
        glow &&
          "border-divider bg-[radial-gradient(60%_55%_at_96%_0%,var(--color-glow)_17%,transparent)] bg-origin-border",
        className,
      )}
      {...props}
    />
  );
}

interface SurfaceHeaderProps {
  title: ReactNode;
  /** One sentence that explains the title. */
  subtitle?: ReactNode;
  /** A large `StatusDisc`, when the title is a result. */
  icon?: ReactNode;
  /** The main action of the card. */
  action?: ReactNode;
}

export function SurfaceHeader({ title, subtitle, icon, action }: SurfaceHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-8 gap-y-5",
        // Two lines are higher than the button next to them. They reach into the padding, so the button does not move down.
        subtitle && "md:-mt-3",
      )}
    >
      <div className="flex min-w-0 gap-7.5 max-md:gap-5">
        {/* Next to the first line, however many lines the title and the sentence below it have. */}
        {icon && <span className="flex h-lh shrink-0 items-center text-title">{icon}</span>}
        <div className="min-w-0">
          <h2 className="text-title font-semibold tracking-[-0.01em]">{title}</h2>
          {subtitle && <p className="mt-0.5 text-subtitle text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function SurfaceFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "mt-10 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-t border-divider pt-6",
        className,
      )}
      {...props}
    />
  );
}
