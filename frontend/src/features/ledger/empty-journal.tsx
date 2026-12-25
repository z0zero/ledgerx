import { useQuery } from "@tanstack/react-query";
import { ArrowLink } from "@/components/arrow-link";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isFiltered, withFilter, type LedgerView } from "@/features/ledger/ledger-view";
import { simulationRunQuery } from "@/lib/api/queries";
import type { Uuid } from "@/lib/api/types";

interface EmptyJournalProps {
  view: LedgerView;
  onClear: () => void;
}

export function EmptyJournal({ view, onClear }: EmptyJournalProps) {
  if (!isFiltered(view)) {
    return (
      <EmptyState
        title="No transactions yet. The first one appears when a wallet receives funds."
        action={<ArrowLink to="/wallets">Open wallets</ArrowLink>}
      />
    );
  }
  if (view.run && !isFiltered(withFilter(view, { run: undefined }))) {
    return <EmptyRun run={view.run} onClear={onClear} />;
  }
  return (
    <EmptyState
      title="No transactions match these filters."
      action={
        <Button variant="outline" size="compact" onClick={onClear}>
          Clear filters
        </Button>
      }
    />
  );
}

/** Some runs are not supposed to reach the ledger. That is a result and not a search without one. */
function EmptyRun({ run, onClear }: { run: Uuid; onClear: () => void }) {
  const { data, isError } = useQuery(simulationRunQuery(run));
  if (!data && !isError) {
    return <Skeleton className="mx-inset h-40" />;
  }
  return (
    <EmptyState
      title={`${data ? `Run ${data.number}` : "This run"} recorded no transactions.`}
      action={
        <Button variant="outline" size="compact" onClick={onClear}>
          Show all transactions
        </Button>
      }
    />
  );
}
