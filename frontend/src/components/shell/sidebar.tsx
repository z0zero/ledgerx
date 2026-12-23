import { useState, type ReactElement } from "react";
import { ArrowUpRight, SquareArrowOutUpRight } from "lucide-react";
import { NavLink } from "react-router";
import { Logo, LogoMark } from "@/components/logo";
import { accountEntries, type AccountActions, type AccountUser } from "@/components/shell/account-entries";
import { Avatar } from "@/components/shell/avatar";
import { API_DOCS_URL, destinations } from "@/components/shell/destinations";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMediaQuery } from "@/lib/hooks/use-media-query";

interface SidebarProps {
  user: AccountUser;
  actions: AccountActions;
}

/** Shrinks to a rail of icons on tablets. */
export function Sidebar({ user, actions }: SidebarProps) {
  return (
    <header className="sticky top-0 flex h-dvh w-19 shrink-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar pt-[1.875rem] pb-10 text-body max-lg:items-center max-md:hidden lg:w-sidebar lg:pr-3.25 lg:pl-4.5">
      <Logo className="ml-3.5 max-lg:hidden" />
      <LogoMark className="lg:hidden" />
      <nav aria-label="Main" className="mt-11 mb-8">
        <ul className="grid gap-3.75">
          {destinations.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <RailTooltip label={label}>
                <NavLink
                  to={to}
                  end={to === "/"}
                  className="flex h-12.5 items-center gap-6.5 rounded-control transition-colors duration-150 hover:bg-highlight/50 active:bg-highlight aria-[current=page]:bg-highlight max-lg:w-12.5 max-lg:justify-center lg:pl-5.25 forced-colors:aria-[current=page]:outline touch:min-h-touch touch:min-w-touch"
                >
                  <Icon aria-hidden className="size-7.5 shrink-0" strokeWidth={1.5} />
                  <span className="max-lg:sr-only">{label}</span>
                </NavLink>
              </RailTooltip>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-auto grid lg:mr-2.25 lg:ml-3 touch:min-w-touch">
        <div className="border-y border-divider/80 py-1.5">
          <RailTooltip label="API docs">
            <a
              href={API_DOCS_URL}
              target="_blank"
              rel="noreferrer"
              className="flex h-12.25 items-center gap-3.5 rounded-control text-small transition-colors duration-150 hover:bg-highlight/50 active:bg-highlight max-lg:justify-center lg:pl-2 touch:min-h-touch"
            >
              <SquareArrowOutUpRight aria-hidden className="size-6 shrink-0" strokeWidth={1.75} />
              <span className="max-lg:sr-only">API docs</span>
              <ArrowUpRight aria-hidden className="-ml-2.5 size-6 max-lg:hidden" strokeWidth={1.75} />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </RailTooltip>
        </div>
        <AccountMenu user={user} actions={actions} />
      </div>
    </header>
  );
}

function AccountMenu({ user, actions }: SidebarProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Account: ${user.displayName}`}
        className="mt-2.75 flex min-w-0 items-center gap-4.5 rounded-control py-1 transition-colors duration-150 hover:bg-highlight/50 active:bg-highlight data-[state=open]:bg-highlight/50 max-lg:justify-center lg:pl-0.5 touch:min-h-touch"
      >
        <Avatar name={user.displayName} />
        <span className="truncate pr-2 text-label max-lg:sr-only">{user.displayName}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="max-w-100 min-w-60">
        {user.email && (
          <>
            <DropdownMenuLabel>{user.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}
        {accountEntries(user.kind, actions).map(({ label, icon: Icon, onSelect }) => (
          <DropdownMenuItem key={label} onSelect={onSelect}>
            <Icon aria-hidden strokeWidth={1.75} />
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Names an icon of the rail. The full sidebar has the name next to the icon, so nothing opens there. Hiding the tooltip with CSS
 * would not be enough: an open tooltip reacts to the Escape key, whether it is visible or not.
 */
function RailTooltip({ label, children }: { label: string; children: ReactElement }) {
  const isRail = useMediaQuery("(width < 64rem)");
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Tooltip open={isRail && isOpen} onOpenChange={setIsOpen}>
      {/* Not a description: the link has this very name already. */}
      <TooltipTrigger asChild aria-describedby={undefined}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
