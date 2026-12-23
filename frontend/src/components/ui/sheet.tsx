import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Dialog as SheetPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;
const SheetTitle = SheetPrimitive.Title;

const sheetVariants = cva(
  "fixed z-50 flex flex-col border-divider bg-panel outline-none data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=open]:duration-220",
  {
    variants: {
      placement: {
        /** Covers a phone from the bottom, comes in from the right on anything larger. */
        panel:
          "inset-0 data-[state=open]:slide-in-from-bottom md:left-auto md:w-110 md:border-l md:data-[state=open]:slide-in-from-right md:data-[state=open]:slide-in-from-bottom-0",
        /** As high as its content, within reach of the thumb. */
        menu: "inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-card border-t pb-[env(safe-area-inset-bottom)] data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
      },
    },
  },
);

function SheetContent({
  placement,
  className,
  ...props
}: ComponentProps<typeof SheetPrimitive.Content> & Required<VariantProps<typeof sheetVariants>>) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-black/65 duration-220 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <SheetPrimitive.Content className={cn(sheetVariants({ placement }), className)} {...props} />
    </SheetPrimitive.Portal>
  );
}

export { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger };
