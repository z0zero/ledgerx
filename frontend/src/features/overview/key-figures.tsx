import type { ReactNode } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Check, RefreshCw, X } from "lucide-react";
import { Kpi, KpiStrip } from "@/components/kpi-strip";
import { StatusLabel } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { healthQuery, reconciliationQuery, walletsQuery } from "@/lib/api/queries";
import { formatRupiah, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

export function KeyFigures() {
  return (
    <KpiStrip>
      <Figure label="Total wallet funds" query={useQuery(walletsQuery())} width="w-72">
        {({ wallets, totalBalance }) => (
          <>
            {formatRupiah(totalBalance)}
            <span className="text-label font-normal text-muted-foreground">
              {pluralize(wallets.length, "wallet")}
            </span>
          </>
        )}
      </Figure>
      <Figure label="Ledger" query={useQuery(reconciliationQuery())} width="w-38">
        {({ balanced }) => (
          <StatusLabel tone={balanced ? "success" : "danger"} icon={balanced ? Check : X} size="md">
            {balanced ? "Balanced" : "Out of balance"}
          </StatusLabel>
        )}
      </Figure>
      <Figure label="API status" query={useQuery(healthQuery())} width="w-26">
        {(status) => (
          <StatusLabel tone={status === "online" ? "success" : "danger"} size="md">
            {status === "online" ? "Online" : "Offline"}
          </StatusLabel>
        )}
      </Figure>
    </KpiStrip>
  );
}

interface FigureProps<T> {
  label: string;
  query: UseQueryResult<T>;
  /** Of a usual value. Keeps the figures next to it in place while this one loads. */
  width: string;
  children: (data: T) => ReactNode;
}

function Figure<T>({ label, query, width, children }: FigureProps<T>) {
  return (
    <Kpi label={label}>
      {query.data !== undefined && children(query.data)}
      {query.isPending && <Skeleton className={cn("h-8", width)} />}
      {query.isError && query.data === undefined && (
        <>
          <span className="text-lead font-medium text-muted-foreground">Not available</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Load again: ${label}`}
            onClick={() => void query.refetch()}
          >
            <RefreshCw aria-hidden />
          </Button>
        </>
      )}
    </Kpi>
  );
}
