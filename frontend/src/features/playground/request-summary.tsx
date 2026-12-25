import type { ReactNode } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { DetailList, DetailRow } from "@/components/detail-list";
import { OutcomeLabel } from "@/components/status";
import { movementOf } from "@/features/playground/movement";
import { presentOutcome } from "@/features/simulation/outcomes";
import type { SimulatedRequest } from "@/lib/api/types";
import { formatCount, formatDuration, formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

/** What happened to a request and why, first in words and then in numbers. */
export function RequestSummary({ request }: { request: SimulatedRequest }) {
  const { outcome, reason, explanation, amount, available, transferred, entries } = request;
  const { tone, icon, label } = presentOutcome(outcome);
  return (
    <>
      <OutcomeLabel tone={tone} icon={icon}>
        {label}
      </OutcomeLabel>
      {reason && <p className="mt-2.5 text-kpi font-semibold text-balance">{reason}</p>}
      <p className="mt-2 text-subtitle text-pretty">{explanation}</p>

      <Group title="Balance impact" className="mt-9">
        {amount !== null && <DetailRow label="Requested">{formatRupiah(amount)}</DetailRow>}
        {available !== null && <DetailRow label="Available">{formatRupiah(available)}</DetailRow>}
        <DetailRow label="Transferred">
          {transferred === null ? "Unknown" : formatRupiah(transferred)}
        </DetailRow>
        <DetailRow label="Ledger entries">
          {transferred === null ? "Unknown" : formatCount(entries.length)}
        </DetailRow>
      </Group>
      <Statement request={request} />
      <TechnicalDetails request={request} />
    </>
  );
}

function Statement({ request }: { request: SimulatedRequest }) {
  const { statement, isAlarming, entries } = movementOf(request);
  const Icon = isAlarming ? ShieldAlert : ShieldCheck;
  return (
    <div className="border-b border-divider py-6.5">
      <p className={cn("flex items-center gap-4.5 pl-1 text-label", isAlarming && "text-danger")}>
        <Icon aria-hidden className="size-8 shrink-0" strokeWidth={1.5} />
        {statement}
      </p>
      {entries.length > 0 && (
        <dl className="mt-3.5 grid gap-2 pl-13.5 text-label">
          {entries.map(({ id, account, balanceBefore, balanceAfter }) => (
            <div key={id} className="flex flex-wrap justify-between gap-x-4">
              <dt className="text-muted-foreground">{account.name}</dt>
              <dd className="tabular-nums">
                {formatRupiah(balanceBefore)}
                <span aria-hidden> → </span>
                <span className="sr-only"> to </span>
                {formatRupiah(balanceAfter)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function TechnicalDetails({ request }: { request: SimulatedRequest }) {
  const { httpStatus, durationMs, requestId, idempotencyKey, transactionId } = request;
  return (
    <Group title="Technical details" className="mt-6">
      <DetailRow label="HTTP status">{httpStatus ?? "No answer"}</DetailRow>
      <DetailRow label="Duration">{formatDuration(durationMs)}</DetailRow>
      {requestId && <IdentifierRow label="Request ID" value={requestId} />}
      {idempotencyKey && <IdentifierRow label="Idempotency key" value={idempotencyKey} />}
      {transactionId && <IdentifierRow label="Transaction ID" value={transactionId} />}
    </Group>
  );
}

function IdentifierRow({ label, value }: { label: string; value: string }) {
  return (
    <DetailRow label={label}>
      <span className="font-mono text-code">{value}</span>
      <CopyButton value={value} label={`Copy ${label.charAt(0).toLowerCase()}${label.slice(1)}`} />
    </DetailRow>
  );
}

interface GroupProps {
  title: string;
  className: string;
  children: ReactNode;
}

function Group({ title, className, children }: GroupProps) {
  return (
    <section className={className}>
      <h3 className="mb-3 text-lead font-semibold">{title}</h3>
      <DetailList>{children}</DetailList>
    </section>
  );
}
