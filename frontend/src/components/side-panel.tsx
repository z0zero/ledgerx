import { use, useEffect, useEffectEvent, useId, useRef } from "react";
import type { ComponentProps, ReactNode, RefObject } from "react";
import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { DockContext } from "@/components/shell/dock-context";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/lib/hooks/use-media-query";

interface SidePanelProps {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  /** Stays in view while the content scrolls. */
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Details or a form next to the page that opened it. On wide screens it docks and the page stays usable, otherwise it covers
 * the page. While it is open it has the focus, afterwards the element that opened it gets the focus back.
 *
 * Pages render it while it is open. It needs a `key` when it moves on to another item, so the focus follows to the new title.
 */
export function SidePanel(props: SidePanelProps) {
  // Lives here, because the content is mounted again when the panel turns from a docked one into a sheet.
  const openerRef = useRef<Element>(null);
  const fits = useMediaQuery("(width >= 75rem)");
  const dock = use(DockContext);

  if (!fits) {
    return <SheetPanel openerRef={openerRef} {...props} />;
  }
  return dock && createPortal(<DockedPanel openerRef={openerRef} {...props} />, dock);
}

type PanelProps = SidePanelProps & { openerRef: RefObject<Element | null> };

function DockedPanel(props: PanelProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const close = useEffectEvent(props.onClose);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) {
        return;
      }
      // An open menu or select closes first, and says so by preventing the default. It has the focus itself. A tooltip that
      // shows up because the mouse rests somewhere does the same, but must not take the key from somebody inside the panel.
      const isInside = event.target instanceof Node && panelRef.current?.contains(event.target);
      if (isInside || !event.defaultPrevented) {
        close();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <aside
      ref={panelRef}
      aria-labelledby={titleId}
      className="flex h-full w-panel animate-in flex-col border-l border-divider duration-220 fade-in-0"
    >
      <PanelContent heading={(heading) => <h2 id={titleId} {...heading} />} {...props} />
    </aside>
  );
}

function SheetPanel(props: PanelProps) {
  return (
    <Sheet open onOpenChange={props.onClose}>
      <SheetContent placement="panel" aria-describedby={undefined}>
        <PanelContent heading={(heading) => <SheetTitle {...heading} />} {...props} />
      </SheetContent>
    </Sheet>
  );
}

interface PanelContentProps extends PanelProps {
  heading: (props: ComponentProps<"h2">) => ReactNode;
}

function PanelContent({ heading, title, subtitle, onClose, footer, openerRef, children }: PanelContentProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    openerRef.current ??= document.activeElement;
    headingRef.current?.focus({ preventScroll: true });
    return () => returnFocus(openerRef.current);
  }, [openerRef]);

  return (
    <>
      <header className="flex items-start justify-between gap-4 pt-[calc(--spacing(6.75)+env(safe-area-inset-top))] pr-4 pl-7.25">
        <div className="min-w-0">
          {heading({
            ref: headingRef,
            tabIndex: -1,
            className: "text-panel-title font-semibold wrap-anywhere outline-none",
            children: title,
          })}
          {subtitle && <p className="mt-1 text-subtitle text-muted-foreground">{subtitle}</p>}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close"
          onClick={onClose}
          className="-mt-1 text-foreground max-md:-mt-2.25"
        >
          <X aria-hidden className="size-8.5" strokeWidth={1.35} />
        </Button>
      </header>
      {/* Without a tabIndex. Browsers let Tab reach such a box if it scrolls and nothing in it can be reached. */}
      <div className="min-h-0 grow overflow-y-auto overscroll-contain -outline-offset-2">
        <div
          // Takes the focus from content that is replaced, and with a click, so the keys scroll the panel and not the page.
          tabIndex={-1}
          className="min-h-full pt-6.5 pr-6 pb-8 pl-7.25 outline-none"
        >
          {children}
        </div>
      </div>
      {footer && (
        // On very small phones the buttons are below each other.
        <footer className="mr-6 ml-7.25 flex flex-wrap items-center justify-between gap-4 border-t border-divider pt-5.5 pb-[calc(--spacing(8.5)+env(safe-area-inset-bottom))] max-[22.5rem]:*:grow">
          {footer}
        </footer>
      )}
    </>
  );
}

/** To be called when the panel is gone. */
function returnFocus(opener: Element | null) {
  // Whoever has moved on to the page next to the docked panel stays there. The focus was in the panel if it is nowhere now.
  if (document.activeElement !== document.body) {
    return;
  }
  // The opener may have disappeared, for example the button of an empty state after the first item was created.
  const target = opener?.isConnected && opener !== document.body ? opener : document.querySelector("main");
  if (target instanceof HTMLElement) {
    target.focus({ preventScroll: true });
  }
}
