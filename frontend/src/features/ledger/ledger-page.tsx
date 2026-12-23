import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useLocation, useSearchParams, type NavigateOptions } from "react-router";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { SectionHeading } from "@/components/section-heading";
import { ErrorState } from "@/components/states";
import { EmptyJournal } from "@/features/ledger/empty-journal";
import { Journal } from "@/features/ledger/journal";
import { JournalFilters } from "@/features/ledger/journal-filters";
import { everything, requestOf, searchOf, viewOf, type LedgerView } from "@/features/ledger/ledger-view";
import { Reconciliation } from "@/features/ledger/reconciliation";
import { TransactionInspector } from "@/features/ledger/transaction-inspector";
import { describeError } from "@/lib/api/client";
import { transactionsQuery } from "@/lib/api/queries";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Marks the history entry that is left when details are closed. The next step takes its place, otherwise everybody who has
 * looked at a few transactions would have to go back through the same view again and again.
 */
const CLOSED = "closed";

export function Component() {
  const [params, setParams] = useSearchParams();
  const view = viewOf(params);
  const isLeftover = useLocation().state === CLOSED;
  const journal = useRef<HTMLElement>(null);
  // Forgets what was typed into the search but not searched for yet.
  const [clearings, setClearings] = useState(0);
  const { data, error, isPlaceholderData, refetch } = useQuery(transactionsQuery(requestOf(view)));
  // Links live longer than transactions, so a page may lie behind the last one.
  const isBeyondEnd = data?.items.length === 0 && data.totalItems > 0 && !isPlaceholderData;

  function show(next: LedgerView, options?: NavigateOptions) {
    // Until the next view is there, the links of the journal lead back to this one. A transition would leave time for that.
    setParams(searchOf(next), { replace: isLeftover, flushSync: true, ...options });
  }

  /** The button that was pressed disappears together with the filter. */
  function showAfterRemoval(next: LedgerView) {
    show(next);
    journal.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <PageHeader title="Ledger" />
      <Reconciliation />
      <section ref={journal} aria-label="Journal" tabIndex={-1} className="mt-14 scroll-mt-6 outline-none">
        <SectionHeading
          title="Journal"
          aside={
            data && (
              <p aria-live="polite" className="text-label text-muted-foreground tabular-nums">
                {pluralize(data.totalItems, "transaction")}
              </p>
            )
          }
        />
        <p className="mt-1 px-inset text-label text-pretty text-muted-foreground">
          Every amount appears twice: as a debit where it comes from and as a credit where it goes.
        </p>
        <div className="mt-6 mb-7">
          <JournalFilters key={clearings} view={view} onChange={show} onRemove={showAfterRemoval} />
        </div>
        {error && !data ? (
          <ErrorState {...describeError(error)} onRetry={() => void refetch()} />
        ) : data?.totalItems === 0 ? (
          <EmptyJournal
            view={view}
            onClear={() => {
              setClearings(clearings + 1);
              showAfterRemoval(everything);
            }}
          />
        ) : (
          <div
            aria-busy={!data || isPlaceholderData}
            className={cn(
              "transition-opacity duration-150",
              // The rows belong to the view before this one, so nobody should open them any more.
              isPlaceholderData && "pointer-events-none opacity-60 delay-150",
            )}
          >
            <Journal
              transactions={isBeyondEnd ? undefined : data?.items}
              openId={view.transaction}
              linkTo={(id) => ({
                to: { search: searchOf({ ...view, transaction: id }) },
                replace: isLeftover,
              })}
            />
          </div>
        )}
        {data && (
          <div className="mt-6 px-inset">
            <Pagination
              page={view.page}
              size={data.size}
              totalItems={data.totalItems}
              onPageChange={(page) => {
                show({ ...view, page });
                // The button is far below the first of the new rows.
                journal.current?.focus({ preventScroll: true });
                journal.current?.scrollIntoView();
              }}
            />
          </div>
        )}
      </section>
      {isBeyondEnd && <Navigate to={{ search: searchOf({ ...view, page: data.totalPages - 1 }) }} replace />}
      {view.transaction && (
        <TransactionInspector
          id={view.transaction}
          known={data?.items.find((transaction) => transaction.id === view.transaction)}
          view={view}
          onClose={() => show({ ...view, transaction: undefined }, { replace: true, state: CLOSED })}
        />
      )}
    </>
  );
}
