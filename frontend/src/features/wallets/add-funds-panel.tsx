import { DetailList, DetailRow } from "@/components/detail-list";
import { MoneyField } from "@/components/form-field";
import { SidePanel } from "@/components/side-panel";
import { Button } from "@/components/ui/button";
import { FormFooter } from "@/features/wallets/form-footer";
import { Outcome, OutcomeFooter, ReplayNote } from "@/features/wallets/outcome";
import { usePaymentForm } from "@/features/wallets/use-payment-form";
import { parseTopUp, type TopUpDraft } from "@/features/wallets/wallet-forms";
import { openTopUps, type PostedPayment, type useTopUp } from "@/lib/api/mutations";
import type { Wallet } from "@/lib/api/types";
import { formatRupiah, formatSignedRupiah } from "@/lib/format";

const EMPTY: TopUpDraft = { amount: null };
const QUICK_AMOUNTS = [50_000, 100_000, 500_000];

interface AddFundsPanelProps {
  wallet: Wallet;
  topUp: ReturnType<typeof useTopUp>;
  onClose: () => void;
}

export function AddFundsPanel({ wallet, topUp, onClose }: AddFundsPanelProps) {
  const { draft, change, errors, isUnclear, isStaying, round, startNew, formProps, footerProps } =
    usePaymentForm({
      movement: "topUp",
      payment: topUp,
      openPayments: openTopUps,
      belongsHere: ({ walletId }) => walletId === wallet.id,
      initial: EMPTY,
      draftOf: ({ amount }) => ({ amount }),
      parse: (values) => parseTopUp(wallet.id, values),
      next: () => EMPTY,
    });

  if (topUp.data) {
    return (
      <SidePanel
        title="Add funds"
        subtitle={wallet.name}
        onClose={onClose}
        footer={<OutcomeFooter transactionId={topUp.data.transaction.id} action="Done" onAction={onClose} />}
      >
        <FundsAdded payment={topUp.data} isStaying={isStaying} />
      </SidePanel>
    );
  }
  return (
    <SidePanel
      title="Add funds"
      subtitle={wallet.name}
      onClose={onClose}
      footer={
        isUnclear ? (
          <FormFooter {...footerProps} action="Try again" cancel="New amount" onCancel={startNew} />
        ) : (
          <FormFooter {...footerProps} action="Add funds" onCancel={onClose} />
        )
      }
    >
      <form key={round} {...formProps} className="grid gap-4">
        <MoneyField
          label="Amount"
          autoFocus={round > 1}
          value={draft.amount}
          readOnly={isUnclear}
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
              disabled={isUnclear}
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

function FundsAdded({ payment, isStaying }: { payment: PostedPayment; isStaying: boolean }) {
  const { transaction, isReplay } = payment;
  const wallet = transaction.entries.find(({ account }) => account.kind === "WALLET");
  return (
    <Outcome tone="success" title={isReplay ? "Already added" : "Funds added"} isStaying={isStaying}>
      {isReplay && <ReplayNote transaction={transaction} />}
      <div className="mt-6">
        <DetailList>
          <DetailRow label="Added">
            <span className="text-success">{formatSignedRupiah(transaction.amount, "IN")}</span>
          </DetailRow>
          {/* The balance after an earlier attempt is not new any more. */}
          {wallet && !isReplay && (
            <DetailRow label="New balance">{formatRupiah(wallet.balanceAfter)}</DetailRow>
          )}
        </DetailList>
      </div>
    </Outcome>
  );
}
