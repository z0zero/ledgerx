import type { ComponentProps } from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;
const TabsContent = TabsPrimitive.Content;

function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={cn("flex gap-7 border-b border-divider", className)} {...props} />;
}

function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "relative rounded-control px-3 pb-3 text-label text-muted-foreground transition-colors duration-150 after:absolute after:inset-x-0 after:-bottom-px after:h-1 after:rounded-full hover:text-foreground active:bg-highlight/50 data-[state=active]:text-foreground data-[state=active]:[-webkit-text-stroke:0.35px] data-[state=active]:after:bg-indigo forced-colors:data-[state=active]:underline touch:min-h-touch",
        className,
      )}
      {...props}
    />
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
