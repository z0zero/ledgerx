import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/*
 * Rows separated by hairlines, without a box. In a container below 36rem there is no room for columns: the header disappears
 * from sight and every row turns into a grid of two columns, in which pages arrange the cells with `order-*` or `hidden`.
 *
 * The roles are spelled out because browsers drop the meaning of a table as soon as its parts get another `display`.
 */

function Table({ caption, className, children, ...props }: ComponentProps<"table"> & { caption: string }) {
  return (
    <div className="@container px-inset">
      <table
        role="table"
        className={cn("block w-full border-separate border-spacing-0 @xl:table", className)}
        {...props}
      >
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

function TableHeader({ className, ...props }: ComponentProps<"thead">) {
  return <thead role="rowgroup" className={cn("@max-xl:sr-only", className)} {...props} />;
}

function TableBody({ className, ...props }: ComponentProps<"tbody">) {
  return <tbody role="rowgroup" className={cn("block @xl:table-row-group", className)} {...props} />;
}

/*
 * The bar and the rounded end of a selected row reach into the margin of the table. Between columns they hang on the cells,
 * because not every browser can position something relative to a table row. High contrast modes leave only the bar.
 */
const selectedRow = cn(
  "bg-selected shadow-[--spacing(-1.5)_0_var(--indigo)] @xl:shadow-none @xl:*:relative",
  "@xl:*:first:before:absolute @xl:*:first:before:-inset-y-px @xl:*:first:before:-left-1.5 @xl:*:first:before:w-1.5 @xl:*:first:before:rounded-l-control @xl:*:first:before:bg-indigo @xl:*:first:before:forced-color-adjust-none",
  "@xl:*:last:after:absolute @xl:*:last:after:-inset-y-px @xl:*:last:after:-right-1.5 @xl:*:last:after:w-1.5 @xl:*:last:after:rounded-r-control @xl:*:last:after:bg-selected",
);

interface TableRowProps extends ComponentProps<"tr"> {
  /** Marks the row whose details are shown elsewhere, for example in the side panel. */
  selected?: boolean;
}

function TableRow({ selected = false, className, ...props }: TableRowProps) {
  return (
    <tr
      role="row"
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-b border-divider px-2.5 py-4 transition-colors duration-150 @xl:table-row",
        props.onClick && "cursor-pointer",
        props.onClick && !selected && "hover:bg-card active:bg-highlight/50",
        selected && selectedRow,
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      role="columnheader"
      scope="col"
      className={cn(
        "border-b border-divider pr-4 pb-4.5 text-left text-overline font-medium tracking-[0.12em] text-muted-foreground uppercase first:pl-4",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: ComponentProps<"td">) {
  return (
    <td
      role="cell"
      className={cn("@xl:h-16 @xl:border-b @xl:border-divider @xl:pr-4 @xl:first:pl-4", className)}
      {...props}
    />
  );
}

export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow };
