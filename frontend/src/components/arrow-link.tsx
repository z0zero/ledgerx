import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link, type To } from "react-router";
import { cn } from "@/lib/utils";

type ArrowLinkProps = {
  children: ReactNode;
  className?: string;
} & (
  | { /** A page of this application. */ to: To; href?: undefined }
  | { /** Anything else. Opens in a new tab. */ href: string; to?: undefined }
);

export function ArrowLink({ to, href, className, children }: ArrowLinkProps) {
  const classes = cn(
    "group -mr-1.75 inline-flex items-center gap-1 rounded-control text-body whitespace-nowrap text-link transition-colors duration-150 hover:text-foreground active:opacity-80 touch:min-h-touch",
    className,
  );
  const arrow = (
    <ArrowUpRight
      aria-hidden
      className="size-6.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
    />
  );
  if (to === undefined) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={classes}>
        {children}
        {arrow}
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link to={to} className={classes}>
      {children}
      {arrow}
    </Link>
  );
}
