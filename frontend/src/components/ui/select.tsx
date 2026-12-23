import type { ComponentProps } from "react";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

const Select = SelectPrimitive.Root;
const SelectValue = SelectPrimitive.Value;

function SelectTrigger({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        "flex h-14 w-full min-w-0 items-center justify-between gap-3 rounded-control border border-input bg-field pr-3 pl-5.25 text-left text-body transition-colors duration-150 hover:bg-highlight/60 active:bg-highlight disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-danger data-placeholder:text-subtle-foreground touch:min-h-touch",
        className,
      )}
      {...props}
    >
      <span className="truncate">{children}</span>
      <SelectPrimitive.Icon asChild>
        <ChevronDown aria-hidden className="size-6.5 shrink-0" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

/** Radix hides the page from screen readers as long as the list is open. What is hidden must not take the focus either. */
function disablePageBehind(list: HTMLElement | null) {
  if (!list) {
    return;
  }
  const page = [...document.body.children].filter((element) => !element.contains(list));
  page.forEach((element) => element.toggleAttribute("inert", true));
  return () => page.forEach((element) => element.toggleAttribute("inert", false));
}

function SelectContent({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        ref={disablePageBehind}
        position="popper"
        sideOffset={6}
        className={cn(
          "z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden rounded-control border border-divider bg-panel shadow-xl shadow-black/50 duration-150 data-[state=open]:animate-in data-[state=open]:fade-in-0",
          className,
        )}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="grid h-7 place-items-center text-muted-foreground">
          <ChevronUp aria-hidden className="size-5" />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-1.5">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="grid h-7 place-items-center text-muted-foreground">
          <ChevronDown aria-hidden className="size-5" />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

function SelectItem({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        "relative flex min-h-12 items-center rounded-control py-2 pr-12 pl-3.75 text-label -outline-offset-2 select-none data-disabled:opacity-50 data-highlighted:bg-highlight touch:min-h-touch",
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="absolute right-3.5 text-link">
        <Check aria-hidden className="size-5" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue };
