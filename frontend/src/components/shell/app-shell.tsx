import { useRef, useState } from "react";
import type { ReactNode } from "react";
import type { AccountActions, AccountUser } from "@/components/shell/account-entries";
import { DockContext } from "@/components/shell/dock-context";
import { TabBar, TopBar } from "@/components/shell/phone-bars";
import { Sidebar } from "@/components/shell/sidebar";
import { useSteadyPage } from "@/components/shell/use-steady-page";

interface AppShellProps extends AccountActions {
  user: AccountUser;
  children: ReactNode;
}

/**
 * The frame around every page: a sidebar, or bars at the top and at the bottom of a phone, and the dock for side panels. The
 * rules that make room for a docked panel are in the style sheet, because one animated number drives all of them.
 */
export function AppShell({ user, children, ...actions }: AppShellProps) {
  const main = useRef<HTMLElement>(null);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  useSteadyPage(main, dock);
  return (
    <DockContext value={dock}>
      <div className="shell flex min-h-dvh max-md:flex-col">
        <a
          href="#content"
          onClick={(event) => {
            // The address holds the state of the view and must not change.
            event.preventDefault();
            main.current?.focus();
          }}
          className="sr-only z-50 rounded-control bg-primary px-6 py-3 text-body font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
        >
          Skip to content
        </a>
        <Sidebar user={user} actions={actions} />
        <TopBar user={user} actions={actions} />
        <main
          ref={main}
          id="content"
          tabIndex={-1}
          className="min-w-0 grow px-5 pt-7 pb-14 text-body outline-none md:pt-page-top md:pr-page-end md:pl-page-start"
        >
          <div className="mx-auto max-w-page">{children}</div>
        </main>
        <TabBar />
        <div
          ref={setDock}
          data-dock
          className="sticky top-0 h-dvh w-dock shrink-0 overflow-hidden bg-panel max-dock:hidden"
        />
      </div>
    </DockContext>
  );
}
