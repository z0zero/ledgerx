import type { ComponentProps } from "react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-input bg-field px-0.75 transition-colors duration-150 after:absolute after:top-1/2 after:left-1/2 after:size-touch after:-translate-1/2 disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-5 rounded-full bg-muted-foreground transition-transform duration-150 data-[state=checked]:translate-x-5 data-[state=checked]:bg-primary-foreground forced-colors:bg-[CanvasText]" />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
