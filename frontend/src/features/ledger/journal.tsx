import type { ReactNode } from "react";
import { ChevronDown, CornerDownRight } from "lucide-react";
import { Link, type LinkProps } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHead, TableHeader } from "@/components/ui/table";
import { TransactionStatusLabel } from "@/features/ledger/transaction-status";
import {
  journalLines,
  momentOf,
  sidesOf,
  transactionName,
  type JournalLine,
} from "@/features/ledger/transactions";
import type { Rupiah, Transaction, Uuid } from "@/lib/api/types";
import { formatRupiah, formatTime, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

/*
 * A transaction is a group of two rows, the debit and the credit. A grid keeps the columns of all groups in line, because a
 * group has to be a box of its own: it reacts and is marked as a whole. The columns only depend on their content when an
 * amount is unusually long, so nothing moves when other transactions arrive.
 *
 * In a narrow container the accounts stand under the transaction and their amounts under each other.
 */
const columns =
  "@xl:block @2xl:grid @2xl:grid-cols-[minmax(--spacing(22.5),0.42fr)_minmax(0,1fr)_minmax(--spacing(40),0.62fr)_minmax(max-content,0.47fr)_minmax(max-content,0.47fr)]";
const allColumns = "@2xl:col-span-full @2xl:grid @2xl:grid-cols-subgrid";
const group = cn("relative block border-b border-divider px-2.5 py-4 @2xl:gap-y-0.5 @2xl:px-0", allColumns);
const line = cn(
  "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 not-first:mt-1 @2xl:mt-0 @2xl:gap-0",
  allColumns,
);
const cell = "min-w-0 @2xl:pr-4 @2xl:first:pl-4";
/** What the transaction was for. In a narrow container that is the last line, together with the time. */
const detailsCell = cn(
  cell,
  "order-last col-span-2 flex justify-between gap-4 text-label text-muted-foreground @2xl:order-none @2xl:col-span-1",
);

/** The marks of a selected row in other tables, around a whole group. */
const openGroup =
  "bg-selected before:absolute before:-inset-y-px before:-left-1.5 before:w-1.5 before:rounded-l-control before:bg-indigo before:forced-color-adjust-none after:absolute after:-inset-y-px after:-right-1.5 after:w-1.5 after:rounded-r-control after:bg-selected";

interface JournalProps {
  /** Undefined while they are loading. */
  transactions: Transaction[] | undefined;
  /** The transaction whose details are open. */
  openId: Uuid | undefined;
  /** Leads to the details of a transaction. */
  linkTo: (id: Uuid) => Pick<LinkProps, "to" | "replace">;
}

export function Journal({ transactions, openId, linkTo }: JournalProps) {
  return (
    <Table caption="Journal" className={columns}>
      <TableHeader className={cn("@max-2xl:sr-only", allColumns)}>
        <tr role="row" className={allColumns}>
          <TableHead>Time</TableHead>
          <TableHead className="truncate">Transaction</TableHead>
          <TableHead>Account</TableHead>
          <TableHead className="min-w-31 text-right">Debit</TableHead>
          <TableHead className="min-w-31 text-right">Credit</TableHead>
        </tr>
      </TableHeader>
      {transactions?.map((transaction) => (
        <JournalGroup
          key={transaction.id}
          transaction={transaction}
          isOpen={transaction.id === openId}
          link={linkTo(transaction.id)}
        />
      )) ?? [1, 2, 3].map((position) => <LoadingGroup key={position} />)}
      {transactions && <Sums transactions={transactions} />}
    </Table>
  );
}

interface JournalGroupProps {
  transaction: Transaction;
  isOpen: boolean;
  link: Pick<LinkProps, "to" | "replace">;
}

function JournalGroup({ transaction, isOpen, link }: JournalGroupProps) {
  const { type, status, amount, origin, note, createdAt } = transaction;
  const [first, second] = journalLines(transaction);
  const isPosted = status === "POSTED";
  const { time, day } = momentOf(createdAt);
  return (
    <tbody
      role="rowgroup"
      className={cn(
        group,
        "transition-colors duration-150",
        isOpen ? openGroup : "hover:bg-card active:bg-highlight/50",
      )}
    >
      <tr role="row" className={line}>
        <td role="cell" className={cn(cell, "hidden text-muted-foreground tabular-nums @2xl:block")}>
          {time}
        </td>
        <td
          role="cell"
          className={cn(cell, "col-span-2 flex flex-wrap items-center gap-x-3 @2xl:col-span-1 @2xl:pr-2")}
        >
          {/* The area of the link is the whole group. */}
          <Link
            {...link}
            aria-current={isOpen || undefined}
            className="font-medium outline-indigo after:absolute after:inset-0 after:-outline-offset-2 focus-visible:outline-none focus-visible:after:outline-2"
          >
            {transactionName(type)}
          </Link>
          {!isPosted && <TransactionStatusLabel status={status} />}
        </td>
        <AccountCell name={first?.account.name} />
        {isPosted ? (
          <AmountCells debit={first?.debit} credit={first?.credit} />
        ) : (
          <NoAmountCell>No entries</NoAmountCell>
        )}
      </tr>
      <tr role="row" className={line}>
        <td
          role="cell"
          className={cn(cell, "hidden text-label text-muted-foreground tabular-nums @2xl:block")}
        >
          {day}
        </td>
        <td role="cell" className={detailsCell}>
          <span className="truncate">{origin ?? note}</span>
          <span className="flex shrink-0 items-center gap-2 tabular-nums @2xl:hidden">
            {formatTime(createdAt)}
            <ChevronDown aria-hidden className="size-5.5" />
          </span>
        </td>
        <AccountCell name={second?.account.name} isDestination />
        {isPosted ? (
          <AmountCells debit={second?.debit} credit={second?.credit} />
        ) : (
          <NoAmountCell>{formatRupiah(amount)} not moved</NoAmountCell>
        )}
      </tr>
    </tbody>
  );
}

function AccountCell({ name, isDestination = false }: { name?: string; isDestination?: boolean }) {
  return (
    <td role="cell" className={cn(cell, "order-2 flex items-baseline gap-2 @2xl:order-none")}>
      {isDestination && (
        <CornerDownRight
          aria-hidden
          className="size-5 shrink-0 self-center text-subtle-foreground"
          strokeWidth={1.75}
        />
      )}
      <span className="line-clamp-2 wrap-anywhere">{name}</span>
    </td>
  );
}

const amountCell = cn(cell, "order-2 text-right whitespace-nowrap tabular-nums @2xl:order-none");

function AmountCells({ debit, credit }: Omit<JournalLine, "account">) {
  return (
    <>
      <AmountCell side="Debit" amount={debit} />
      <AmountCell side="Credit" amount={credit} />
    </>
  );
}

function AmountCell({ side, amount }: { side: "Debit" | "Credit"; amount?: Rupiah }) {
  return (
    <td role="cell" className={cn(amountCell, "empty:hidden @2xl:empty:block")}>
      {amount !== undefined && (
        <>
          <span aria-hidden className="mr-3 text-small text-muted-foreground @2xl:hidden">
            {side}
          </span>
          {formatRupiah(amount)}
        </>
      )}
    </td>
  );
}

function NoAmountCell({ children }: { children: ReactNode }) {
  return (
    <td role="cell" colSpan={2} className={cn(amountCell, "text-muted-foreground @2xl:col-span-2")}>
      {children}
    </td>
  );
}

/** Two columns that add up to the same amount are the whole idea of double entry. */
function Sums({ transactions }: { transactions: Transaction[] }) {
  const { debits, credits } = sidesOf(transactions.flatMap(({ entries }) => entries));
  if (debits === 0 && credits === 0) {
    return null;
  }
  return (
    <tfoot role="rowgroup" className={cn("block px-2.5 py-4 font-medium @2xl:px-0", allColumns)}>
      <tr role="row" className={cn(line, "@max-xs:grid-cols-1")}>
        <td role="cell" className={cn(cell, "@xs:row-span-2 @2xl:col-span-3 @2xl:row-span-1")}>
          Sum of {pluralize(transactions.length, "transaction")}
        </td>
        <AmountCells debit={debits} credit={credits} />
      </tr>
    </tfoot>
  );
}

function LoadingGroup() {
  return (
    <tbody role="rowgroup" className={group}>
      <tr role="row" className={cn(line, "items-center")}>
        <td role="cell" className={cn(cell, "hidden @2xl:block")}>
          <TextSkeleton className="w-14" />
        </td>
        <td role="cell" className={cn(cell, "col-span-2 @2xl:col-span-1")}>
          <TextSkeleton className="w-28" />
        </td>
        <td role="cell" className={cell}>
          <TextSkeleton className="w-24" />
        </td>
        <td role="cell" className={cn(cell, "text-right")}>
          <TextSkeleton className="w-24" />
        </td>
        <td role="cell" className={cn(cell, "hidden @2xl:block")} />
      </tr>
      <tr role="row" className={cn(line, "items-center")}>
        <td role="cell" className={cn(cell, "hidden @2xl:block")} />
        <td role="cell" className={detailsCell}>
          <TextSkeleton className="w-36" />
        </td>
        <td role="cell" className={cell}>
          <TextSkeleton className="w-24" />
        </td>
        <td role="cell" className={cn(cell, "hidden @2xl:block")} />
        <td role="cell" className={cn(cell, "text-right")}>
          <TextSkeleton className="w-24" />
        </td>
      </tr>
    </tbody>
  );
}

/** As high as the line of text that takes its place. */
function TextSkeleton({ className }: { className: string }) {
  return <Skeleton className={cn("my-[0.2lh] inline-block h-[0.6lh] max-w-full align-top", className)} />;
}
