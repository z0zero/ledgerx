import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

function Input({ className, type = "text", ...props }: ComponentProps<"input">) {
  return (
    <input
      type={type}
      className={cn(
        "h-14 w-full min-w-0 rounded-control border border-input bg-field px-4.75 text-subtitle -outline-offset-1 transition-colors duration-150 placeholder:text-subtle-foreground read-only:opacity-50 disabled:opacity-50 aria-invalid:border-danger touch:min-h-touch",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
