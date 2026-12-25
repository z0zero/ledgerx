import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import { ArrowLink } from "@/components/arrow-link";
import { CodeBlock } from "@/components/code-block";
import { CopyButton } from "@/components/copy-button";
import { DetailList, DetailRow } from "@/components/detail-list";
import { SidePanel } from "@/components/side-panel";
import { ErrorState } from "@/components/states";
import { Unavailable } from "@/components/unavailable";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { everything, searchOf, type LedgerView } from "@/features/ledger/ledger-view";
import { TransactionOutcome } from "@/features/ledger/transaction-status";
import { sidesOf, transactionName } from "@/features/ledger/transactions";
import { describeError, hasCode } from "@/lib/api/client";
import { transactionQuery } from "@/lib/api/queries";
import type { AccountRef, DeclineReason, LedgerEntry, Transaction, Uuid } from "@/lib/api/types";
import { formatRupiah, formatSignedRupiah, formatTimestamp } from "@/lib/format";

interface TransactionInspectorProps {
  id: Uuid;
  /** The transaction as the journal already shows it. It never changes, so it is not loaded again. */
  known: Transaction | undefined;
  view: LedgerView;
  onClose: () => void;
}

export function TransactionInspector({ id, known, view, onClose }: TransactionInspectorProps) {
  const { data: transaction, error, refetch } = useQuery({ ...transactionQuery(id), initialData: known });
  // Stays the same from one transaction to the next, so their entries can be compared.
  const [tab, setTab] = useState("summary");

  if (hasCode(error, "TRANSACTION_NOT_FOUND")) {
    return <Unavailable what="transaction" to={{ search: searchOf({ ...view, transaction: undefined }) }} />;
  }
  return (
    <SidePanel
      key={id}
      title={transaction ? transactionName(transaction.type) : "Transaction"}
      onClose={onClose}
    >
      {error ? (
        <ErrorState {...describeError(error)} onRetry={() => void refetch()} />
      ) : (
        <Tabs value={tab} onValueChange={setTab} aria-busy={!transaction}>
          <TabsList aria-label="Details">
            <TabsTrigger value="summary">Summary</TabsTrigger>
            <TabsTrigger value="entries">Entries</TabsTrigger>
            <TabsTrigger value="record">Record</TabsTrigger>
          </TabsList>
          {transaction ? <Details transaction={transaction} /> : <Skeleton className="mt-8 h-90" />}
        </Tabs>
      )}
    </SidePanel>
  );
}

function Details({ transaction }: { transaction: Transaction }) {
  return (
    <>
      <TabsContent value="summary" className="pt-8">
        <Summary transaction={transaction} />
      </TabsContent>
      <TabsContent value="entries" className="pt-7">
        <Entries entries={transaction.entries} />
      </TabsContent>
      <TabsContent value="record" className="pt-7">
        <CodeBlock code={JSON.stringify(transaction, null, 2)} language="json" label="Transaction record" />
      </TabsContent>
    </>
  );
}

function Summary({ transaction }: { transaction: Transaction }) {
  const {
    id,
    status,
    amount,
    debitAccount,
    creditAccount,
    note,
    createdAt,
    origin,
    correlationId,
    requestId,
  } = transaction;
  const isPosted = status === "POSTED";
  return (
    <>
      <TransactionOutcome status={status} />
      {isPosted ? (
        <p className="mt-2.5 text-kpi font-semibold tabular-nums">{formatRupiah(amount)}</p>
      ) : (
        <Refusal transaction={transaction} />
      )}
      <div className="mt-5">
        <DetailList>
          {!isPosted && (
            <>
              <DetailRow label="Requested">{formatRupiah(amount)}</DetailRow>
              <DetailRow label="Transferred">{formatRupiah(sidesOf(transaction.entries).credits)}</DetailRow>
            </>
          )}
          <DetailRow label="From">
            <AccountLink account={debitAccount} />
          </DetailRow>
          <DetailRow label="To">
            <AccountLink account={creditAccount} />
          </DetailRow>
          {note && <DetailRow label="Note">{note}</DetailRow>}
          <DetailRow label="Time">{formatTimestamp(createdAt)}</DetailRow>
          {origin && correlationId && (
            <DetailRow label="Origin">
              <ArrowLink
                to={`/playground?run=${correlationId}`}
                className="mr-0 text-label whitespace-normal touch:-my-2"
              >
                {origin}
              </ArrowLink>
            </DetailRow>
          )}
        </DetailList>
      </div>
      <h3 className="mt-9 mb-1.5 text-lead font-semibold">Technical details</h3>
      <DetailList>
        <DetailRow label="Request ID">
          <Identifier value={requestId} copyLabel="Copy request ID" />
        </DetailRow>
        <DetailRow label="Transaction ID">
          <Identifier value={id} copyLabel="Copy transaction ID" />
        </DetailRow>
      </DetailList>
    </>
  );
}

const reasons: Record<DeclineReason, string> = { INSUFFICIENT_FUNDS: "Insufficient funds" };

function Refusal({ transaction: { declineReason, amount, availableBalance } }: { transaction: Transaction }) {
  return (
    <>
      {declineReason && <p className="mt-2.5 text-kpi font-semibold">{reasons[declineReason]}</p>}
      {availableBalance !== null && (
        <p className="mt-2 text-subtitle text-pretty">
          {`Only ${formatRupiah(availableBalance)} was available for this ${formatRupiah(amount)} transfer.`}
        </p>
      )}
    </>
  );
}

/** Leads to everything else that happened to the account. */
function AccountLink({ account }: { account: AccountRef }) {
  return (
    <Link
      to={{ search: searchOf({ ...everything, account: account.id }) }}
      aria-label={`${account.name}, show its transactions`}
      className="rounded-sm text-link underline-offset-4 hover:underline touch:-my-2 touch:inline-flex touch:min-h-touch touch:items-center"
    >
      {account.name}
    </Link>
  );
}

function Identifier({ value, copyLabel }: { value: string; copyLabel: string }) {
  return (
    <>
      <span className="font-mono text-code">{value}</span>
      <CopyButton value={value} label={copyLabel} />
    </>
  );
}

function Entries({ entries }: { entries: LedgerEntry[] }) {
  if (entries.length === 0) {
    return <Statement>No entries were written, because no money moved.</Statement>;
  }
  const { debits, credits } = sidesOf(entries);
  return (
    <>
      {entries.map((entry) => (
        <Entry key={entry.id} entry={entry} />
      ))}
      {debits === credits ? (
        <Statement>Both sides are equal: {formatRupiah(debits)}</Statement>
      ) : (
        <p className="mt-6 flex items-center gap-4 text-label text-danger">
          <TriangleAlert aria-hidden className="size-7 shrink-0" strokeWidth={1.5} />
          The two sides differ: {formatRupiah(debits)} and {formatRupiah(credits)}
        </p>
      )}
    </>
  );
}

const sides: Record<LedgerEntry["direction"], string> = { DEBIT: "Debit", CREDIT: "Credit" };

function Entry({ entry: { account, direction, balanceBefore, balanceAfter } }: { entry: LedgerEntry }) {
  const change = balanceAfter - balanceBefore;
  return (
    <section className="mb-9">
      <div className="mb-1 flex items-baseline justify-between gap-6">
        <h3 className="min-w-0 text-lead font-semibold wrap-anywhere">{account.name}</h3>
        <p className="text-label text-muted-foreground">{sides[direction]}</p>
      </div>
      <DetailList>
        <DetailRow label="Before">{formatRupiah(balanceBefore)}</DetailRow>
        <DetailRow label="Change">{formatSignedRupiah(change, change < 0 ? "OUT" : "IN")}</DetailRow>
        <DetailRow label="After">{formatRupiah(balanceAfter)}</DetailRow>
      </DetailList>
      {account.kind === "FUNDING_SOURCE" && (
        <p className="mt-2.5 text-small text-muted-foreground">
          All virtual money comes from here. The balance shows how much was given out so far.
        </p>
      )}
    </section>
  );
}

function Statement({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-4 text-label">
      <ShieldCheck aria-hidden className="size-7 shrink-0 text-muted-foreground" strokeWidth={1.5} />
      <span>{children}</span>
    </p>
  );
}
