import { ArrowLink } from "@/components/arrow-link";
import { DetailList, DetailRow } from "@/components/detail-list";
import { MoneyField } from "@/components/form-field";
import { SidePanel } from "@/components/side-panel";
import { Button } from "@/components/ui/button";
import { FormFooter } from "@/features/wallets/form-footer";
import { describeMoneyFailure } from "@/features/wallets/money-failure";
import { Outcome } from "@/features/wallets/outcome";
import { parseTopUp, type TopUpDraft } from "@/features/wallets/wallet-forms";
import type { TopUp, useTopUp } from "@/lib/api/mutations";
import type { Transaction, Wallet } from "@/lib/api/types";
import { formatRupiah, formatSignedRupiah } from "@/lib/format";
import { useForm } from "@/lib/hooks/use-form";

const EMPTY: TopUpDraft = { amount: null };
const QUICK_AMOUNTS = [50_000, 100_000, 500_000];

interface AddFundsPanelProps {
  wallet: Wallet;
  topUp: ReturnType<typeof useTopUp>;
  onClose: () => void;
}

export function AddFundsPanel({ wallet, topUp, onClose }: AddFundsPanelProps) {
  const { draft, change, restart, errors, failure, formProps } = useForm({
    initial: EMPTY,
    parse: (values) => parseTopUp(wallet.id, values),
    onSubmit: submit,
    error: topUp.error,
    fieldOf: { BALANCE_LIMIT_EXCEEDED: "amount" },
  });

  function submit(input: TopUp) {
    topUp.mutate(input, { onSuccess: () => restart(EMPTY) });
  }

  if (topUp.data) {
    return (
      <SidePanel
        title="Add funds"
        subtitle={wallet.name}
        onClose={onClose}
        footer={
          <>
            <ArrowLink to={`/ledger?tx=${topUp.data.id}`}>View in ledger</ArrowLink>
            <Button size="panel" onClick={onClose}>
              Done
            </Button>
          </>
        }
      >
        <FundsAdded transaction={topUp.data} />
      </SidePanel>
    );
  }
  return (
    <SidePanel
      title="Add funds"
      subtitle={wallet.name}
      onClose={onClose}
      footer={
        <FormFooter
          formId={formProps.id}
          action="Add funds"
          pending={topUp.isPending}
          problem={failure ? describeMoneyFailure(failure, "topUp") : undefined}
          onCancel={onClose}
        />
      }
    >
      <form {...formProps} className="grid gap-4">
        <MoneyField
          label="Amount"
          value={draft.amount}
          onChange={(amount) => change({ amount })}
          error={errors.amount}
        />
        <div role="group" aria-label="Common amounts" className="grid grid-cols-3 gap-2.5">
          {QUICK_AMOUNTS.map((amount) => (
            <Button
              key={amount}
              variant="outline"
              size="compact"
              aria-pressed={draft.amount === amount}
              onClick={() => change({ amount })}
              className="px-1 text-small tabular-nums aria-pressed:border-link aria-pressed:text-link aria-pressed:inset-ring aria-pressed:inset-ring-link"
            >
              {formatRupiah(amount)}
            </Button>
          ))}
        </div>
      </form>
    </SidePanel>
  );
}

function FundsAdded({ transaction }: { transaction: Transaction }) {
  const wallet = transaction.entries.find(({ account }) => account.kind === "WALLET");
  return (
    <Outcome tone="success" title="Funds added">
      <div className="mt-6">
        <DetailList>
          <DetailRow label="Added">
            <span className="text-success">{formatSignedRupiah(transaction.amount, "IN")}</span>
          </DetailRow>
          {wallet && <DetailRow label="New balance">{formatRupiah(wallet.balanceAfter)}</DetailRow>}
        </DetailList>
      </div>
    </Outcome>
  );
}
