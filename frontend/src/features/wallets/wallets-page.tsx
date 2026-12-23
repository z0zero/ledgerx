import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRightLeft, Plus } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { Kpi, KpiStrip } from "@/components/kpi-strip";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Unavailable } from "@/components/unavailable";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AddFundsPanel } from "@/features/wallets/add-funds-panel";
import { NewWalletPanel } from "@/features/wallets/new-wallet-panel";
import { TransferPanel } from "@/features/wallets/transfer-panel";
import { WalletHistory, WalletHistorySkeleton } from "@/features/wallets/wallet-history";
import { WalletList, WalletListSkeleton } from "@/features/wallets/wallet-list";
import { readView, searchOf } from "@/features/wallets/wallet-view";
import { describeError } from "@/lib/api/client";
import { useTopUp, useTransfer } from "@/lib/api/mutations";
import { walletsQuery } from "@/lib/api/queries";
import type { Uuid, WalletList as Wallets } from "@/lib/api/types";
import { formatRupiah, pluralize } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks/use-media-query";

export function Component() {
  const { data, error, isFetching, refetch } = useQuery(walletsQuery());
  return (
    <>
      <PageHeader title="Wallets" />
      {data ? (
        <Workspace {...data} isRefreshing={isFetching} refreshError={error} />
      ) : error ? (
        <ErrorState {...describeError(error)} onRetry={() => void refetch()} />
      ) : (
        <WorkspaceSkeleton />
      )}
    </>
  );
}

type OpenPanel = { kind: "new-wallet" } | { kind: "transfer" } | { kind: "add-funds"; walletId: Uuid };

interface WorkspaceProps extends Wallets {
  isRefreshing: boolean;
  /** Why the wallets may be out of date, if they could not be loaded again. */
  refreshError: Error | null;
}

function Workspace({ wallets, totalBalance, isRefreshing, refreshError }: WorkspaceProps) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const view = readView(params);
  const selected = view.walletId ? wallets.find(({ id }) => id === view.walletId) : wallets[0];
  // When the selected wallet is gone, a transfer that has already begun stays on the screen.
  const source = selected ?? wallets[0];
  const historyStart = useVisibleHistory(selected?.id);

  const [panel, setPanel] = useState<OpenPanel | null>(null);
  const [created, setCreated] = useState<string>();
  const topUp = useTopUp();
  const transfer = useTransfer();
  // The answer belongs to the panel that asked for it. Until it is there, no other panel may take its place.
  const isPaying = topUp.isPending || transfer.isPending;
  const funded = panel?.kind === "add-funds" ? wallets.find(({ id }) => id === panel.walletId) : undefined;

  function open(next: OpenPanel) {
    if (isPaying) {
      return;
    }
    topUp.reset();
    transfer.reset();
    setPanel(next);
  }

  function close() {
    if (!isPaying) {
      setPanel(null);
    }
  }

  return (
    <>
      <Summary
        total={
          <span className="flex flex-wrap items-center gap-x-5">
            {formatRupiah(totalBalance)}
            <span className="text-label font-normal text-muted-foreground">
              {pluralize(wallets.length, "wallet")}
            </span>
          </span>
        }
      >
        {wallets.length > 0 && (
          <Button
            variant="outline"
            aria-expanded={panel?.kind === "new-wallet"}
            onClick={() => open({ kind: "new-wallet" })}
          >
            <Plus aria-hidden />
            New wallet
          </Button>
        )}
        {wallets.length > 1 && (
          <Button
            variant={panel?.kind === "transfer" ? "outline" : "primary"}
            aria-expanded={panel?.kind === "transfer"}
            onClick={() => open({ kind: "transfer" })}
          >
            <ArrowRightLeft aria-hidden />
            Transfer
          </Button>
        )}
      </Summary>

      {wallets.length === 0 ? (
        <EmptyState
          title="You have no wallets yet."
          action={
            <Button onClick={() => open({ kind: "new-wallet" })}>
              <Plus aria-hidden />
              Create your first wallet
            </Button>
          }
        />
      ) : (
        <WalletList
          wallets={wallets}
          selectedId={selected?.id}
          onAddFunds={({ id }) => open({ kind: "add-funds", walletId: id })}
        />
      )}
      {wallets.length > 0 && <SimulationNote />}
      <div ref={historyStart} />
      {selected ? (
        <WalletHistory
          wallet={selected}
          view={view}
          onAddFunds={() => open({ kind: "add-funds", walletId: selected.id })}
        />
      ) : (
        view.walletId && (
          <>
            <WalletHistorySkeleton />
            {/* The wallet may have been created a moment ago. Only a list that is up to date can tell that it does not exist. */}
            {!isRefreshing && !refreshError && <Unavailable what="wallet" to={{ search: "" }} />}
          </>
        )
      )}

      {panel?.kind === "new-wallet" && (
        <NewWalletPanel
          onClose={close}
          onCreated={({ id, name }) => {
            close();
            setCreated(name);
            void navigate({ search: searchOf({ walletId: id }) });
          }}
        />
      )}
      {panel?.kind === "transfer" && source && (
        <TransferPanel wallets={wallets} source={source} transfer={transfer} onClose={close} />
      )}
      {funded && <AddFundsPanel key={funded.id} wallet={funded} topUp={topUp} onClose={close} />}
      {panel?.kind === "add-funds" && !funded && <Unavailable what="wallet" to={{ search: "" }} />}

      {/* Everybody else sees the new wallet in the list. */}
      <p role="status" className="sr-only">
        {created && `${created} was created.`}
      </p>
    </>
  );
}

/**
 * Below a long list of wallets the history is out of sight, but choosing a wallet has to have a visible effect. As long as the
 * first rows are in view, the page stays where it is.
 */
function useVisibleHistory(walletId: Uuid | undefined) {
  const start = useRef<HTMLDivElement>(null);
  const shown = useRef(walletId);
  const isMotionReduced = useReducedMotion();
  useEffect(() => {
    if (shown.current === walletId || !start.current) {
      return;
    }
    shown.current = walletId;
    if (start.current.getBoundingClientRect().top > window.innerHeight * 0.7) {
      start.current.scrollIntoView({ block: "center", behavior: isMotionReduced ? "auto" : "smooth" });
    }
  }, [walletId, isMotionReduced]);
  return start;
}

/** How much there is, and what can be done with it. */
function Summary({ total, children }: { total: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-5">
      <KpiStrip>
        <Kpi label="Total wallet funds">{total}</Kpi>
      </KpiStrip>
      <div className="flex flex-wrap gap-4 pr-0.5 max-md:w-full max-md:*:grow">{children}</div>
    </div>
  );
}

function WorkspaceSkeleton() {
  return (
    <div aria-busy>
      <Summary
        total={
          <div className="flex h-lh items-center">
            <Skeleton className="h-8 w-72" />
          </div>
        }
      >
        <Button variant="outline" disabled>
          <Plus aria-hidden />
          New wallet
        </Button>
        <Button disabled>
          <ArrowRightLeft aria-hidden />
          Transfer
        </Button>
      </Summary>
      <WalletListSkeleton />
      <SimulationNote />
      <WalletHistorySkeleton />
    </div>
  );
}

/** They have the same names, so somebody who has just seen a simulation would miss its result here. */
function SimulationNote() {
  return (
    <p className="mt-4 px-inset text-label text-pretty text-muted-foreground">
      Simulations run with wallets of their own and leave these as they are.
    </p>
  );
}
