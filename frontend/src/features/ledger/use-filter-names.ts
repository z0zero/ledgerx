import { useQuery } from "@tanstack/react-query";
import { accountName } from "@/features/ledger/transactions";
import { hasCode } from "@/lib/api/client";
import { simulationRunQuery, transactionsQuery, walletQuery } from "@/lib/api/queries";
import type { Uuid } from "@/lib/api/types";

/*
 * A link only carries the id of a run or an account. The name is part of every transaction it took part in. If there is none,
 * for example after a run whose requests were all blocked, the run or the wallet itself is asked.
 */

export interface FilterName {
  /** Undefined while it is loading. */
  name?: string;
  /** It does not exist, or not any more, for example after the sandbox was reset. */
  isMissing: boolean;
}

export function useRunName(run: Uuid): FilterName {
  const newest = useQuery(transactionsQuery({ runId: run, size: 1 }));
  const lookup = useQuery({ ...simulationRunQuery(run), enabled: newest.data?.totalItems === 0 });
  const name = newest.data?.items[0]?.origin ?? (lookup.data && `Run ${lookup.data.number}`);
  return {
    name: name ?? (newest.isError || lookup.isError ? "One simulation run" : undefined),
    isMissing: hasCode(lookup.error, "SIMULATION_NOT_FOUND"),
  };
}

export function useAccountName(account: Uuid): FilterName {
  const newest = useQuery(transactionsQuery({ accountId: account, size: 1 }));
  const lookup = useQuery({ ...walletQuery(account), enabled: newest.data?.totalItems === 0 });
  const [transaction] = newest.data?.items ?? [];
  const name = transaction ? accountName(transaction, account) : lookup.data?.name;
  return {
    name: name ?? (newest.isError || lookup.isError ? "One account" : undefined),
    isMissing: hasCode(lookup.error, "WALLET_NOT_FOUND"),
  };
}
