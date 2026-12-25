import type { NewWallet, TopUp, Transfer } from "@/lib/api/mutations";
import type { Rupiah, Uuid, Wallet } from "@/lib/api/types";
import { formatRupiah } from "@/lib/format";
import type { Parsed } from "@/lib/hooks/use-form";

const MAX_AMOUNT = 1_000_000_000;
const AMOUNT_MESSAGE = `Enter an amount between ${formatRupiah(1)} and ${formatRupiah(MAX_AMOUNT)}.`;

export function parseNewWallet({ name }: NewWallet): Parsed<NewWallet, NewWallet> {
  return name.trim() === "" ? { errors: { name: "Enter a name." } } : { input: { name: name.trim() } };
}

export interface TopUpDraft {
  amount: Rupiah | null;
}

export function parseTopUp(walletId: Uuid, { amount }: TopUpDraft): Parsed<TopUp, TopUpDraft> {
  return isAllowed(amount) ? { input: { walletId, amount } } : { errors: { amount: AMOUNT_MESSAGE } };
}

export interface TransferDraft {
  /** Empty until a wallet is chosen. */
  sourceWalletId: Uuid;
  destinationWalletId: Uuid;
  amount: Rupiah | null;
  note: string;
}

/** Between two wallets there is only one way for the money to go. With more of them, the destination is up to the user. */
export function newTransfer(source: Wallet, wallets: Wallet[]): TransferDraft {
  const [destination, ...others] = wallets.filter(({ id }) => id !== source.id);
  return {
    sourceWalletId: source.id,
    destinationWalletId: destination && others.length === 0 ? destination.id : "",
    amount: null,
    note: "",
  };
}

/** What the fields show for a transfer that was sent. */
export function draftOf({ note = "", ...transfer }: Transfer): TransferDraft {
  return { ...transfer, note };
}

/** Choosing the destination as the source turns the transfer around, so both are never the same wallet. */
export function withSource(draft: TransferDraft, sourceWalletId: Uuid): TransferDraft {
  const isTurnedAround = draft.destinationWalletId === sourceWalletId;
  return {
    ...draft,
    sourceWalletId,
    destinationWalletId: isTurnedAround ? draft.sourceWalletId : draft.destinationWalletId,
  };
}

/** The balance does not matter here: an overdraft is a valid request, and declining it is the job of the ledger. */
export function parseTransfer(draft: TransferDraft, wallets: Wallet[]): Parsed<Transfer, TransferDraft> {
  const { sourceWalletId, destinationWalletId, amount } = draft;
  // A wallet can disappear after it was chosen, for example with a reset in another tab.
  const exists = (walletId: Uuid) => wallets.some(({ id }) => id === walletId);
  if (exists(sourceWalletId) && exists(destinationWalletId) && isAllowed(amount)) {
    const note = draft.note.trim();
    return { input: { sourceWalletId, destinationWalletId, amount, ...(note !== "" && { note }) } };
  }
  return {
    errors: {
      sourceWalletId: exists(sourceWalletId) ? undefined : "Choose a wallet.",
      destinationWalletId: exists(destinationWalletId) ? undefined : "Choose a wallet.",
      amount: isAllowed(amount) ? undefined : AMOUNT_MESSAGE,
    },
  };
}

function isAllowed(amount: Rupiah | null): amount is Rupiah {
  return amount !== null && amount >= 1 && amount <= MAX_AMOUNT;
}
