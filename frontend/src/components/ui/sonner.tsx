import { CircleCheck, OctagonX } from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/** Confirms actions that have no visible result of their own. Everything else is reported where it happened. */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="bottom-center"
      // Long enough to look at a page that has just changed, and then at the reason for it.
      duration={10_000}
      // Above the tab bar on phones.
      mobileOffset={{ bottom: "6rem" }}
      icons={{
        success: <CircleCheck aria-hidden className="size-5 text-success" />,
        error: <OctagonX aria-hidden className="size-5 text-danger" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-(--width) items-center gap-3 rounded-control border border-divider bg-panel px-4.5 py-3.5 font-sans text-small shadow-xl shadow-black/50",
          description: "text-muted-foreground",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
