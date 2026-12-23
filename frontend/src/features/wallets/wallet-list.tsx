import { Plus, WalletMinimal } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { searchOf } from "@/features/wallets/wallet-view";
import type { Uuid, Wallet } from "@/lib/api/types";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

const row = "relative mx-inset flex min-h-18.5 items-center border-b border-divider";

/** Name and balance side by side, or below each other in narrow containers. */
const content =
  "grid min-w-0 grow grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4.5 rounded-control py-3 pl-3 font-medium wrap-anywhere @xl:grid-cols-[auto_minmax(0,1fr)_auto] @xl:gap-x-6.5 @xl:pl-4";
const icon = "size-7.5 @max-xl:row-span-2";
const balance = "text-lead font-semibold tabular-nums @max-xs:text-body";
const action = "ml-1 px-3 @xl:ml-6 @xl:px-4";

/** The background and the bar reach into the margin and cover the lines, like the selected row of a table. */
const selected = cn(
  "before:absolute before:-inset-x-1.5 before:-inset-y-px before:-z-10 before:rounded-control before:bg-selected",
  "after:absolute after:-inset-y-px after:-left-1.5 after:w-1.25 after:rounded-l-control after:bg-indigo after:forced-color-adjust-none",
);

const selectable =
  "before:absolute before:-inset-x-1.5 before:inset-y-0 before:-z-10 before:rounded-control before:transition-colors before:duration-150 hover:before:bg-card active:before:bg-highlight/50";

interface WalletListProps {
  wallets: Wallet[];
  selectedId: Uuid | undefined;
  onAddFunds: (wallet: Wallet) => void;
}

/** Where the money is. Choosing a wallet shows its history. */
export function WalletList({ wallets, selectedId, onAddFunds }: WalletListProps) {
  return (
    <ul aria-label="Wallets" className="@container isolate">
      {wallets.map((wallet) => {
        const isSelected = wallet.id === selectedId;
        return (
          <li key={wallet.id} className={cn(row, isSelected ? selected : selectable)}>
            <Link
              to={{ search: searchOf({ walletId: wallet.id }) }}
              aria-current={isSelected || undefined}
              className={content}
            >
              <WalletMinimal aria-hidden className={icon} strokeWidth={1.5} />
              <span>{wallet.name}</span>
              {/* The key lets every new balance fade in. */}
              <span
                key={wallet.balance}
                className={cn(balance, "animate-in transition-none duration-500 fade-in-0")}
              >
                {formatRupiah(wallet.balance)}
              </span>
            </Link>
            <Button
              variant="link"
              size="compact"
              aria-label={`Add funds to ${wallet.name}`}
              onClick={() => onAddFunds(wallet)}
              className={action}
            >
              <Plus aria-hidden className="@max-xs:hidden" />
              Add funds
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** Two rows, because every demo session starts with two wallets. */
export function WalletListSkeleton() {
  return (
    <div className="@container">
      {[1, 2].map((number) => (
        <div key={number} className={row}>
          <div className={content}>
            <Skeleton className={icon} />
            <div className="flex h-lh items-center">
              <Skeleton className="h-5 w-24" />
            </div>
            <div className={cn(balance, "flex h-lh items-center")}>
              <Skeleton className="h-6 w-32" />
            </div>
          </div>
          <div className={action}>
            <Skeleton className="h-5 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}
