import type { ComponentProps } from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

function RadioGroup({ className, ...props }: ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return <RadioGroupPrimitive.Root className={cn("grid gap-1", className)} {...props} />;
}

/** One option: the whole row can be clicked. */
function RadioGroupItem({ className, children, ...props }: ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <label className={cn("flex min-h-11 items-center gap-3.5 text-label touch:min-h-touch", className)}>
      <RadioGroupPrimitive.Item
        className="grid size-5.5 shrink-0 place-items-center rounded-full border border-input bg-field transition-colors duration-150 disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary"
        {...props}
      >
        <RadioGroupPrimitive.Indicator className="size-2.25 rounded-full bg-primary-foreground forced-colors:bg-[CanvasText]" />
      </RadioGroupPrimitive.Item>
      {children}
    </label>
  );
}

export { RadioGroup, RadioGroupItem };
