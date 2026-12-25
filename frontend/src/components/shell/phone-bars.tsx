import { SquareArrowOutUpRight } from "lucide-react";
import { NavLink } from "react-router";
import { Logo } from "@/components/logo";
import { SandboxHint } from "@/components/sandbox-hint";
import { accountEntries, type AccountActions, type AccountUser } from "@/components/shell/account-entries";
import { Avatar } from "@/components/shell/avatar";
import { API_DOCS_URL, destinations } from "@/components/shell/destinations";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

interface TopBarProps {
  user: AccountUser;
  actions: AccountActions;
}

export function TopBar({ user, actions }: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-sidebar-border bg-sidebar px-5 pt-[calc(--spacing(2.5)+env(safe-area-inset-top))] pb-2.5 md:hidden">
      <Logo className="mr-auto gap-3.5" />
      <SandboxHint className="gap-2.5 text-label" />
      <AccountSheet user={user} actions={actions} />
    </header>
  );
}

const entryClasses =
  "flex min-h-[48px] w-full items-center gap-4.5 rounded-control px-3.5 text-left text-body transition-colors duration-150 hover:bg-highlight";

function AccountSheet({ user, actions }: TopBarProps) {
  return (
    <Sheet>
      <SheetTrigger
        aria-label={`Account: ${user.displayName}`}
        className="grid size-touch shrink-0 place-items-center rounded-full"
      >
        <Avatar name={user.displayName} />
      </SheetTrigger>
      <SheetContent placement="menu" aria-describedby={undefined}>
        <div className="flex items-center gap-4.5 border-b border-divider px-7.5 py-5.5">
          <Avatar name={user.displayName} />
          <div className="min-w-0">
            <SheetTitle className="text-body font-medium wrap-anywhere">{user.displayName}</SheetTitle>
            {user.email && <p className="text-small wrap-anywhere text-muted-foreground">{user.email}</p>}
          </div>
        </div>
        <ul className="grid gap-1 p-4">
          {accountEntries(user.kind, actions).map(({ label, icon: Icon, onSelect }) => (
            <li key={label}>
              <SheetClose onClick={onSelect} className={entryClasses}>
                <Icon aria-hidden className="size-7" strokeWidth={1.75} />
                {label}
              </SheetClose>
            </li>
          ))}
          <li>
            <a href={API_DOCS_URL} target="_blank" rel="noreferrer" className={entryClasses}>
              <SquareArrowOutUpRight aria-hidden className="size-7" strokeWidth={1.75} />
              API docs
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </li>
        </ul>
      </SheetContent>
    </Sheet>
  );
}

export function TabBar() {
  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 z-40 border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex">
        {destinations.map(({ to, label, icon: Icon }) => (
          <li key={to} className="min-w-0 flex-1">
            <NavLink
              to={to}
              end={to === "/"}
              className="group flex h-15 min-h-[52px] flex-col items-center justify-center gap-0.5 text-[0.6875rem] text-muted-foreground -outline-offset-2 aria-[current=page]:text-foreground"
            >
              <span className="rounded-full px-4.5 py-1 transition-colors duration-150 group-active:bg-highlight/60 group-aria-[current=page]:bg-highlight forced-colors:group-aria-[current=page]:outline">
                <Icon aria-hidden className="size-7" strokeWidth={1.75} />
              </span>
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
