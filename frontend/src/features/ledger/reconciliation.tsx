import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, RefreshCw, TriangleAlert, X } from "lucide-react";
import { Kpi, KpiStrip } from "@/components/kpi-strip";
import { ErrorState } from "@/components/states";
import { StatusLabel } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ReconciliationAlert } from "@/features/ledger/reconciliation-alert";
import { checkSummary } from "@/features/ledger/reconciliation-report";
import { describeError } from "@/lib/api/client";
import { reconciliationQuery } from "@/lib/api/queries";
import type { ReconciliationReport } from "@/lib/api/types";
import { formatClock, formatRupiah } from "@/lib/format";

/** Whether the books are sound, checked by the backend every time somebody asks. */
export function Reconciliation() {
  const { data: report, error, refetch } = useQuery(reconciliationQuery());

  if (error && !report) {
    return <ErrorState {...describeError(error)} onRetry={() => void refetch()} />;
  }
  return (
    <section aria-label="Reconciliation" aria-busy={!report}>
      <KpiStrip>
        <Kpi label="Status">
          {report ? (
            <BooksStatus balanced={report.balanced} />
          ) : (
            <Skeleton className="my-[0.1lh] h-[0.8lh] w-42" />
          )}
        </Kpi>
        <Kpi label="Total debits">
          {report ? formatRupiah(report.totalDebits) : <Skeleton className="my-[0.1lh] h-[0.8lh] w-42" />}
        </Kpi>
        <Kpi label="Total credits">
          {report ? formatRupiah(report.totalCredits) : <Skeleton className="my-[0.1lh] h-[0.8lh] w-42" />}
        </Kpi>
      </KpiStrip>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-x-10 gap-y-4 pr-inset pl-3 max-md:pl-0">
        <div className="min-w-0 grow basis-md text-label text-pretty text-muted-foreground">
          <p>Reconciling adds up all entries again and compares the result with the stored balances.</p>
          <div role="status">
            {report ? (
              <LastCheck report={report} error={error} />
            ) : (
              <Skeleton className="my-[0.2lh] h-[0.6lh] w-80" />
            )}
          </div>
        </div>
        <ReconcileButton onReconcile={async () => (await refetch()).isSuccess} />
      </div>
      {report && !report.balanced && <ReconciliationAlert report={report} />}
    </section>
  );
}

function BooksStatus({ balanced }: { balanced: boolean }) {
  return balanced ? (
    <StatusLabel tone="success" icon={Check} size="md">
      Balanced
    </StatusLabel>
  ) : (
    <StatusLabel tone="danger" icon={X} size="md">
      Out of balance
    </StatusLabel>
  );
}

/** The figures stay when a later check fails, so it has to be clear how old they are. */
function LastCheck({ report, error }: { report: ReconciliationReport; error: Error | null }) {
  if (error) {
    return (
      <p className="flex items-start gap-2.5 text-danger">
        <TriangleAlert aria-hidden className="mt-1 size-5 shrink-0" />
        {`The last check failed. ${describeError(error).detail} These results are from ${formatClock(report.checkedAt)}.`}
      </p>
    );
  }
  return (
    <p key={report.checkedAt} className="animate-in tabular-nums transition-none duration-500 fade-in-0">
      {checkSummary(report)}
    </p>
  );
}

const CONFIRMATION_MS = 2_000;

/** Confirms the check in place, because in a sound ledger all results stay the same. */
function ReconcileButton({ onReconcile }: { onReconcile: () => Promise<boolean> }) {
  const [state, setState] = useState<"idle" | "checking" | "confirmed">("idle");

  useEffect(() => {
    if (state !== "confirmed") {
      return;
    }
    const timer = setTimeout(() => setState("idle"), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [state]);

  async function reconcile() {
    setState("checking");
    setState((await onReconcile()) ? "confirmed" : "idle");
  }

  return (
    <Button variant="outline" size="compact" pending={state === "checking"} onClick={() => void reconcile()}>
      {state === "confirmed" ? <Check aria-hidden className="text-success" /> : <RefreshCw aria-hidden />}
      Reconcile now
    </Button>
  );
}
