import { TextField } from "@/components/form-field";
import { SidePanel } from "@/components/side-panel";
import { FormFooter } from "@/features/wallets/form-footer";
import { parseNewWallet } from "@/features/wallets/wallet-forms";
import { BackendUnreachableError, describeError } from "@/lib/api/client";
import { useCreateWallet } from "@/lib/api/mutations";
import type { Wallet } from "@/lib/api/types";
import { useForm } from "@/lib/hooks/use-form";

interface NewWalletPanelProps {
  onClose: () => void;
  onCreated: (wallet: Wallet) => void;
}

export function NewWalletPanel({ onClose, onCreated }: NewWalletPanelProps) {
  const create = useCreateWallet();
  const { draft, change, errors, failure, formProps } = useForm({
    initial: { name: "" },
    parse: parseNewWallet,
    onSubmit: (wallet) => create.mutate(wallet, { onSuccess: onCreated }),
    error: create.error,
    fieldOf: { WALLET_NAME_TAKEN: "name" },
  });
  return (
    <SidePanel
      title="New wallet"
      onClose={onClose}
      footer={
        <FormFooter
          formId={formProps.id}
          action="Create wallet"
          pending={create.isPending}
          problem={failure ? describeFailure(failure) : undefined}
          onCancel={onClose}
        />
      }
    >
      <form {...formProps}>
        <TextField
          label="Name"
          autoComplete="off"
          maxLength={40}
          value={draft.name}
          onChange={(event) => change({ name: event.currentTarget.value })}
          error={errors.name}
        />
      </form>
    </SidePanel>
  );
}

function describeFailure(error: Error) {
  return error instanceof BackendUnreachableError
    ? "LedgerX did not answer, so the wallet may or may not have been created. It is safe to try again: a name can be used only once."
    : describeError(error).detail;
}
