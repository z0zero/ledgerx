import { ShieldCheck } from "lucide-react";
import { FormField, MoneyField, TextField } from "@/components/form-field";
import { SidePanel } from "@/components/side-panel";
import { TransferFlow } from "@/components/transfer-flow/transfer-flow";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormFooter } from "@/features/wallets/form-footer";
import { Outcome, OutcomeFooter, ReplayNote } from "@/features/wallets/outcome";
import { usePaymentForm } from "@/features/wallets/use-payment-form";
import { draftOf, newTransfer, parseTransfer, withSource } from "@/features/wallets/wallet-forms";
import { openTransfers, type TransferResult, type useTransfer } from "@/lib/api/mutations";
import type { Rupiah, Transaction, Uuid, Wallet } from "@/lib/api/types";
import { formatRupiah } from "@/lib/format";

interface TransferPanelProps {
  wallets: Wallet[];
  /** Where the money comes from unless the user chooses another wallet. */
  source: Wallet;
  transfer: ReturnType<typeof useTransfer>;
  onClose: () => void;
}

export function TransferPanel({ wallets, source, transfer, onClose }: TransferPanelProps) {
  const exists = (walletId: Uuid) => wallets.some(({ id }) => id === walletId);
  const { draft, change, errors, isUnclear, isStaying, round, startNew, formProps, footerProps } =
    usePaymentForm({
      movement: "transfer",
      payment: transfer,
      openPayments: openTransfers,
      belongsHere: (sent) => exists(sent.sourceWalletId) && exists(sent.destinationWalletId),
      initial: newTransfer(source, wallets),
      draftOf,
      parse: (values) => parseTransfer(values, wallets),
      next: (sent) => ({ ...sent, amount: null, note: "" }),
    });

  if (transfer.data) {
    return (
      <SidePanel
        title="Transfer"
        onClose={onClose}
        footer={
          <OutcomeFooter
            transactionId={transactionIdOf(transfer.data)}
            action="New transfer"
            onAction={startNew}
          />
        }
      >
        <TransferOutcome result={transfer.data} isStaying={isStaying} />
      </SidePanel>
    );
  }
  const available = wallets.find(({ id }) => id === draft.sourceWalletId)?.balance;
  return (
    <SidePanel
      title="Transfer"
      onClose={onClose}
      footer={
        isUnclear ? (
          <FormFooter {...footerProps} action="Try again" cancel="New transfer" onCancel={startNew} />
        ) : (
          <FormFooter {...footerProps} action="Transfer" onCancel={onClose} />
        )
      }
    >
      <form key={round} {...formProps} className="grid gap-6">
        <WalletSelect
          label="From"
          wallets={wallets}
          value={draft.sourceWalletId}
          disabled={isUnclear}
          onChange={(id) => change(withSource(draft, id))}
          error={errors.sourceWalletId}
        />
        <WalletSelect
          label="To"
          wallets={wallets.filter(({ id }) => id !== draft.sourceWalletId)}
          value={draft.destinationWalletId}
          disabled={isUnclear}
          onChange={(id) => change({ destinationWalletId: id })}
          error={errors.destinationWalletId}
        />
        <MoneyField
          label="Amount"
          // Between the same wallets again, so only the amount is missing.
          autoFocus={round > 1}
          // The balance may already be the one after this transfer.
          hint={
            available !== undefined &&
            !isUnclear && <AvailableHint amount={draft.amount} available={available} />
          }
          value={draft.amount}
          readOnly={isUnclear}
          onChange={(amount) => change({ amount })}
          error={errors.amount}
        />
        <TextField
          label="Note (optional)"
          autoComplete="off"
          maxLength={140}
          value={draft.note}
          readOnly={isUnclear}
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
  disabled: boolean;
  onChange: (id: Uuid) => void;
  error?: string;
}

function WalletSelect({ label, wallets, value, disabled, onChange, error }: WalletSelectProps) {
  const chosen = wallets.find(({ id }) => id === value);
  return (
    <FormField label={label} error={error}>
      {(ids) => (
        <Select value={chosen?.id ?? ""} disabled={disabled} onValueChange={onChange}>
          <SelectTrigger {...ids}>
            <SelectValue placeholder="Choose a wallet">{chosen?.name}</SelectValue>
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

function TransferOutcome({ result, isStaying }: { result: TransferResult; isStaying: boolean }) {
  if (result.status === "POSTED") {
    const { transaction, isReplay } = result;
    return (
      <Outcome
        tone="success"
        title={isReplay ? "Already completed" : "Transfer completed"}
        isStaying={isStaying}
      >
        {isReplay && (
          <ReplayNote transaction={transaction}>The balances below are from that moment.</ReplayNote>
        )}
        <div className="mt-8">
          <CompletedFlow transaction={transaction} />
        </div>
      </Outcome>
    );
  }
  return (
    <Outcome tone="warning" title="Transfer declined" isStaying={isStaying}>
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
