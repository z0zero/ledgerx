import { useRef, useState } from "react";
import { FlaskConical } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Says on every page what this is, and that no real money is involved. */
export function SandboxHint({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        ref={trigger}
        // A press closes a tooltip by default. Here it opens it, because fingers cannot hover.
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
        className={cn(
          "inline-flex items-center gap-3 rounded-control text-body text-muted-foreground transition-colors duration-150 hover:text-foreground touch:min-h-touch",
          className,
        )}
      >
        <FlaskConical aria-hidden className="size-7.5" strokeWidth={1.5} />
        Sandbox
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="end"
        onPointerDownOutside={(event) => {
          if (event.target instanceof Node && trigger.current?.contains(event.target)) {
            event.preventDefault();
          }
        }}
      >
        LedgerX shows how a ledger keeps every transfer correct. All funds are virtual.
      </TooltipContent>
    </Tooltip>
  );
}
