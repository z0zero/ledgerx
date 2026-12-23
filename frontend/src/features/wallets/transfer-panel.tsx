import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { ArrowLink } from "@/components/arrow-link";
import { FormField, MoneyField, TextField } from "@/components/form-field";
import { SidePanel } from "@/components/side-panel";
import { TransferFlow } from "@/components/transfer-flow/transfer-flow";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormFooter } from "@/features/wallets/form-footer";
import { describeMoneyFailure } from "@/features/wallets/money-failure";
import { Outcome } from "@/features/wallets/outcome";
import { newTransfer, parseTransfer, withSource } from "@/features/wallets/wallet-forms";
import type { Transfer, TransferResult, useTransfer } from "@/lib/api/mutations";
import type { Rupiah, Transaction, Uuid, Wallet } from "@/lib/api/types";
import { formatRupiah } from "@/lib/format";
import { useForm } from "@/lib/hooks/use-form";

interface TransferPanelProps {
  wallets: Wallet[];
  /** Where the money comes from unless the user chooses another wallet. */
  source: Wallet;
  transfer: ReturnType<typeof useTransfer>;
  onClose: () => void;
}

export function TransferPanel({ wallets, source, transfer, onClose }: TransferPanelProps) {
  const [isRepeated, setIsRepeated] = useState(false);
  const { draft, change, restart, errors, failure, formProps } = useForm({
    initial: newTransfer(source, wallets),
    parse: parseTransfer,
    onSubmit: submit,
    error: transfer.error,
    fieldOf: { BALANCE_LIMIT_EXCEEDED: "amount" },
  });

  function submit(input: Transfer) {
    transfer.mutate(input, { onSuccess: () => restart({ ...draft, amount: null, note: "" }) });
  }

  function repeat() {
    transfer.reset();
    setIsRepeated(true);
  }

  if (transfer.data) {
    return (
      <SidePanel
        title="Transfer"
        onClose={onClose}
        footer={
          <>
            <ArrowLink to={`/ledger?tx=${transactionIdOf(transfer.data)}`}>View in ledger</ArrowLink>
            <Button size="panel" onClick={repeat}>
              New transfer
            </Button>
          </>
        }
      >
        <TransferOutcome result={transfer.data} />
      </SidePanel>
    );
  }
  const available = wallets.find(({ id }) => id === draft.sourceWalletId)?.balance;
  return (
    <SidePanel
      title="Transfer"
      onClose={onClose}
      footer={
        <FormFooter
          formId={formProps.id}
          action="Transfer"
          pending={transfer.isPending}
          problem={failure ? describeMoneyFailure(failure, "transfer") : undefined}
          onCancel={onClose}
        />
      }
    >
      <form {...formProps} className="grid gap-6">
        <WalletSelect
          label="From"
          wallets={wallets}
          value={draft.sourceWalletId}
          onChange={(id) => change(withSource(draft, id))}
          error={errors.sourceWalletId}
        />
        <WalletSelect
          label="To"
          wallets={wallets.filter(({ id }) => id !== draft.sourceWalletId)}
          value={draft.destinationWalletId}
          onChange={(id) => change({ destinationWalletId: id })}
          error={errors.destinationWalletId}
        />
        <MoneyField
          label="Amount"
          // Between the same wallets again, so only the amount is missing.
          autoFocus={isRepeated}
          hint={available !== undefined && <AvailableHint amount={draft.amount} available={available} />}
          value={draft.amount}
          onChange={(amount) => change({ amount })}
          error={errors.amount}
        />
        <TextField
          label="Note (optional)"
          autoComplete="off"
          maxLength={140}
          value={draft.note}
          onChange={(event) => change({ note: event.currentTarget.value })}
          error={errors.note}
        />
      </form>
    </SidePanel>
  );
}

interface WalletSelectProps {
  label: string;
  wallets: Wallet[];
  value: Uuid;
  onChange: (id: Uuid) => void;
  error?: string;
}

function WalletSelect({ label, wallets, value, onChange, error }: WalletSelectProps) {
  return (
    <FormField label={label} error={error}>
      {(ids) => (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger {...ids}>
            <SelectValue placeholder="Choose a wallet">
              {wallets.find(({ id }) => id === value)?.name}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {wallets.map(({ id, name, balance }) => (
              <SelectItem key={id} value={id}>
                <span className="block wrap-anywhere">{name}</span>
                <span className="block text-small text-muted-foreground tabular-nums">
                  {formatRupiah(balance)}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}

/** An overdraft may be sent, because seeing the real rejection is what a sandbox is for. It just should not be a surprise. */
function AvailableHint({ amount, available }: { amount: Rupiah | null; available: Rupiah }) {
  const isOverdraft = amount !== null && amount > available;
  return (
    <span role="status">
      {isOverdraft
        ? `Only ${formatRupiah(available)} is available, so this transfer will be declined. You can still send it.`
        : `${formatRupiah(available)} available.`}
    </span>
  );
}

function transactionIdOf(result: TransferResult) {
  return result.status === "POSTED" ? result.transaction.id : result.transactionId;
}

function TransferOutcome({ result }: { result: TransferResult }) {
  if (result.status === "POSTED") {
    return (
      <Outcome tone="success" title="Transfer completed">
        <div className="mt-8">
          <CompletedFlow transaction={result.transaction} />
        </div>
      </Outcome>
    );
  }
  return (
    <Outcome tone="warning" title="Transfer declined">
      <p className="mt-4 text-subtitle text-muted-foreground">{result.detail}</p>
      <p className="mt-6 flex items-center gap-4.5 border-y border-divider py-4.5 text-label">
        <ShieldCheck aria-hidden className="size-7 shrink-0" strokeWidth={1.75} />
        No funds moved.
      </p>
    </Outcome>
  );
}

function CompletedFlow({ transaction }: { transaction: Transaction }) {
  const debit = transaction.entries.find(({ direction }) => direction === "DEBIT");
  const credit = transaction.entries.find(({ direction }) => direction === "CREDIT");
  if (!debit || !credit) {
    return null;
  }
  return (
    <TransferFlow
      source={{ name: debit.account.name, balance: debit.balanceAfter, before: debit.balanceBefore }}
      destination={{ name: credit.account.name, balance: credit.balanceAfter, before: credit.balanceBefore }}
      lanes={[
        {
          id: transaction.id,
          kind: "completed",
          direction: "forward",
          count: 1,
          label: () => formatRupiah(transaction.amount),
        },
      ]}
      state="finished"
    />
  );
}
