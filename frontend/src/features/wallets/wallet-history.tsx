import { useEffect, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router";
import { Pagination } from "@/components/pagination";
import { SectionHeading } from "@/components/section-heading";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TransactionStatusLabel } from "@/features/ledger/transaction-status";
import { transactionName } from "@/features/ledger/transactions";
import { searchOf, type WalletView } from "@/features/wallets/wallet-view";
import { describeError, hasCode } from "@/lib/api/client";
import { queryKeys, walletTransactionsQuery } from "@/lib/api/queries";
import type { DeclineReason, Wallet, WalletTransaction } from "@/lib/api/types";
import { formatRupiah, formatSignedRupiah, formatTime, formatTimestamp } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Few enough to have the wallets, the history and its pages on one screen. */
const PAGE_SIZE = 10;

const declineReasons: Record<DeclineReason, string> = { INSUFFICIENT_FUNDS: "Insufficient funds" };

/**
 * In narrow containers a row has two lines: description and amount, then status and time. In containers of medium width there
 * is no room for the balance next to the reason of a decline, so one of them gives way.
 */
const columns = {
  time: "whitespace-nowrap text-muted-foreground @max-xl:order-4 @max-xl:text-right @max-xl:text-label",
  description: "@max-xl:order-1 @xl:py-2.5",
  amount: "text-right whitespace-nowrap tabular-nums @max-xl:order-2",
  balance: "text-right whitespace-nowrap tabular-nums @max-3xl:hidden",
  status: "@max-xl:order-3 @xl:py-2.5 @xl:pl-4.5 @3xl:pl-10",
  reason: "text-small whitespace-nowrap text-muted-foreground @xl:block @xl:pl-9.5 @3xl:@max-4xl:hidden",
  link: "w-0 @max-xl:absolute @max-xl:inset-0 @max-xl:w-auto @xl:pr-0",
};

interface WalletHistoryProps {
  wallet: Wallet;
  view: WalletView;
  onAddFunds: () => void;
}

/** What happened to the money of one wallet, the latest first. */
export function WalletHistory({ wallet, view, onAddFunds }: WalletHistoryProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const history = useQuery(walletTransactionsQuery(wallet.id, { page: view.page, size: PAGE_SIZE }));
  const title = `Transactions in ${wallet.name}`;

  const isGone = hasCode(history.error, "WALLET_NOT_FOUND");
  useEffect(() => {
    if (isGone) {
      // The list still has it, so the list is out of date. The new one leads to a wallet that exists.
      void queryClient.invalidateQueries({ queryKey: queryKeys.walletList });
    }
  }, [isGone, queryClient]);

  if (!history.data) {
    return (
      <HistorySection title={title}>
        {history.error ? (
          <ErrorState {...describeError(history.error)} onRetry={() => void history.refetch()} />
        ) : (
          <HistoryTableSkeleton caption={title} />
        )}
      </HistorySection>
    );
  }
  const { items, totalItems } = history.data;
  if (totalItems > 0 && items.length === 0) {
    // The address names a page behind the last one.
    return (
      <HistorySection title={title}>
        <HistoryTableSkeleton caption={title} />
        {!history.isPlaceholderData && <Navigate to={{ search: searchOf({ ...view, page: 0 }) }} replace />}
      </HistorySection>
    );
  }
  return (
    <HistorySection title={title}>
      {totalItems === 0 ? (
        <EmptyState
          title="Nothing has happened in this wallet yet."
          action={<Button onClick={onAddFunds}>Add funds</Button>}
        />
      ) : (
        <div
          aria-busy={history.isPlaceholderData || undefined}
          className={cn("transition-opacity duration-150", history.isPlaceholderData && "opacity-60")}
        >
          <Table caption={title}>
            <HistoryHeader />
            <TableBody>
              {items.map((transaction) => (
                <HistoryRow key={transaction.transactionId} transaction={transaction} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="mt-6 px-inset">
        <Pagination
          page={view.page}
          size={PAGE_SIZE}
          totalItems={totalItems}
          onPageChange={(page) => void navigate({ search: searchOf({ ...view, page }) })}
        />
      </div>
    </HistorySection>
  );
}

function HistorySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-12 wrap-anywhere">
      <SectionHeading title={title} />
      <div className="mt-6">{children}</div>
    </section>
  );
}

function HistoryHeader() {
  return (
    <TableHeader>
      <TableRow>
        <TableHead>Time</TableHead>
        <TableHead>Description</TableHead>
        <TableHead className="text-right">Amount</TableHead>
        <TableHead className="text-right whitespace-nowrap @max-3xl:hidden">Balance after</TableHead>
        <TableHead className="pl-4.5 @3xl:pl-10">Status</TableHead>
        <TableHead>
          <span className="sr-only">Ledger</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function HistoryRow({ transaction }: { transaction: WalletTransaction }) {
  const { type, direction, counterparty, note, amount, balanceAfter, status, declineReason, createdAt } =
    transaction;
  const navigate = useNavigate();
  const isDeclined = status === "DECLINED";
  const isIncoming = direction === "IN";
  const ledger = `/ledger?tx=${transaction.transactionId}`;
  const descriptionId = `description-${transaction.transactionId}`;
  return (
    <TableRow
      onClick={() => void navigate(ledger)}
      className="animate-in duration-300 fade-in-0 @max-xl:relative @max-xl:items-start"
    >
      <TableCell className={columns.time}>
        <time dateTime={createdAt} title={formatTimestamp(createdAt)}>
          {formatTime(createdAt)}
        </time>
        <ArrowUpRight aria-hidden className="-mr-1 ml-1.5 inline size-5.5 @xl:hidden" strokeWidth={1.75} />
      </TableCell>
      <TableCell id={descriptionId} className={columns.description}>
        <span className="block">
          {type === "TOP_UP" ? transactionName(type) : `${isIncoming ? "From" : "To"} ${counterparty}`}
        </span>
        {/* Takes the room there is without asking for more, so a long note does not move the other columns. */}
        {note && <span className="block w-0 min-w-full text-small text-muted-foreground">{note}</span>}
      </TableCell>
      {/* Without a sign and crossed out, because this money never moved. */}
      <TableCell className={cn(columns.amount, isDeclined && "text-subtle-foreground line-through")}>
        {isDeclined ? (
          formatRupiah(amount)
        ) : (
          <span className={isIncoming ? "text-success" : undefined}>
            {formatSignedRupiah(amount, direction)}
          </span>
        )}
      </TableCell>
      <TableCell className={cn(columns.balance, isDeclined && "text-subtle-foreground")}>
        {balanceAfter === null ? "Unchanged" : formatRupiah(balanceAfter)}
      </TableCell>
      <TableCell className={cn(columns.status, "@max-xl:flex @max-xl:flex-wrap @max-xl:gap-x-3")}>
        <TransactionStatusLabel status={status} />
        {declineReason && <span className={columns.reason}>{declineReasons[declineReason]}</span>}
      </TableCell>
      <TableCell className={columns.link}>
        <Link
          to={ledger}
          aria-label="View in ledger"
          aria-describedby={descriptionId}
          // The row reacts to the same click.
          onClick={(event) => event.stopPropagation()}
          className="grid size-11 place-items-center rounded-control text-muted-foreground @max-xl:size-full"
        >
          <ArrowUpRight aria-hidden className="size-6 @max-xl:hidden" strokeWidth={1.75} />
        </Link>
      </TableCell>
    </TableRow>
  );
}

/** While the wallets themselves are being loaded, not even the name of the wallet is known. */
export function WalletHistorySkeleton() {
  return (
    <section className="mt-12">
      <div className="mx-inset flex h-lh items-center text-section">
        <Skeleton className="h-7 w-88" />
      </div>
      <div className="mt-6">
        <HistoryTableSkeleton caption="Transactions" />
      </div>
    </section>
  );
}

function HistoryTableSkeleton({ caption }: { caption: string }) {
  return (
    // Fades in slowly, because most answers are faster and a flash of gray would only be a disturbance.
    <Table caption={caption} aria-busy className="animate-in duration-700 fade-in-0">
      <HistoryHeader />
      <TableBody>
        {[1, 2, 3].map((row) => (
          <TableRow key={row}>
            <TableCell className={columns.time}>
              <Skeleton className="inline-block h-5 w-14 align-middle" />
            </TableCell>
            <TableCell className={columns.description}>
              <Skeleton className="inline-block h-5 w-44 align-middle" />
            </TableCell>
            <TableCell className={columns.amount}>
              <Skeleton className="inline-block h-5 w-28 align-middle" />
            </TableCell>
            <TableCell className={columns.balance}>
              <Skeleton className="inline-block h-5 w-28 align-middle" />
            </TableCell>
            <TableCell className={columns.status}>
              <Skeleton className="inline-block h-5 w-26 align-middle" />
            </TableCell>
            <TableCell className={columns.link}>
              <span className="block size-11 @max-xl:hidden" />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
