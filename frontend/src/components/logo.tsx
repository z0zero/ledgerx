import { cn } from "@/lib/utils";

/** An L folded from two strips. `public/favicon.svg` holds the same drawing. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 36 38.4" className={cn("h-9.5 shrink-0", className)}>
      <path fill="#a5a2ff" d="M0 8.6 10.4 0v25.6l-9 6.8L0 31z" />
      <path fill="#4a48e8" d="M10.4 0l8.5 5.1v14.8l-8.5 5.7z" />
      <path fill="#6664f8" d="M20 21.2h16v8.3H12.3z" />
      <path fill="#afacff" d="M12.3 29.5H36l-6.4 8.9H8L6.2 36z" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-5 text-brand font-semibold", className)}>
      <LogoMark />
      LedgerX
    </span>
  );
}
