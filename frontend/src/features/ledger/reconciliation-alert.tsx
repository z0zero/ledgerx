import { TriangleAlert } from "lucide-react";
import { StatusDisc } from "@/components/status";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { alarmTitle, failedChecks } from "@/features/ledger/reconciliation-report";
import type { ReconciliationReport, Rupiah } from "@/lib/api/types";
import { formatRupiah, formatSignedRupiah } from "@/lib/format";

export function ReconciliationAlert({ report }: { report: ReconciliationReport }) {
  return (
    <div role="alert" className="mt-8 rounded-card border border-danger/50 bg-danger/5 px-6.5 py-6">
      <div className="flex gap-4.5">
        <StatusDisc tone="danger" icon={TriangleAlert} size="md" />
        <div className="min-w-0">
          <p className="text-body font-medium">{alarmTitle(report)}</p>
          {failedChecks(report).map((sentence) => (
            <p key={sentence} className="text-label text-muted-foreground">
              {sentence}
            </p>
          ))}
        </div>
      </div>
      {report.discrepancies.length > 0 && <Discrepancies items={report.discrepancies} />}
    </div>
  );
}

function Discrepancies({ items }: { items: ReconciliationReport["discrepancies"] }) {
  return (
    <div className="mt-4">
      <Table caption="Balances that do not match">
        <TableHeader>
          <TableRow>
            <TableHead>Account</TableHead>
            <TableHead className="text-right">Stored balance</TableHead>
            <TableHead className="text-right">Sum of entries</TableHead>
            <TableHead className="text-right">Difference</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="tabular-nums">
          {items.map(({ account, storedBalance, derivedBalance, difference }) => (
            <TableRow key={account.id} className="last:border-b-0">
              <TableCell>{account.name}</TableCell>
              <BalanceCell label="Stored balance" amount={storedBalance} />
              <BalanceCell label="Sum of entries" amount={derivedBalance} />
              <TableCell className="text-right text-danger">
                {formatSignedRupiah(difference, difference < 0 ? "OUT" : "IN")}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** In a narrow container there is no header above the amount that says what it is. */
function BalanceCell({ label, amount }: { label: string; amount: Rupiah }) {
  return (
    <TableCell className="order-last col-span-2 flex justify-between gap-4 text-muted-foreground @xl:table-cell @xl:text-right @xl:text-foreground">
      <span aria-hidden className="@xl:hidden">
        {label}
      </span>
      {formatRupiah(amount)}
    </TableCell>
  );
}
