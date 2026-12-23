import { useMutation, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { api, ApiError, hasCode, read, retryDelay } from "@/lib/api/client";
import { isOutcomeUnknown, submitOnce, type Attempt } from "@/lib/api/idempotency";
import { queryKeys } from "@/lib/api/queries";
import type {
  Rupiah,
  SimulationRequest,
  SimulationRun,
  Transaction,
  Uuid,
  Wallet,
  WalletList,
} from "@/lib/api/types";

export interface NewWallet {
  name: string;
}

export interface TopUp {
  walletId: Uuid;
  amount: Rupiah;
}

export interface Transfer {
  sourceWalletId: Uuid;
  destinationWalletId: Uuid;
  amount: Rupiah;
  note?: string;
}

/** The money has moved. */
export interface PostedPayment {
  status: "POSTED";
  transaction: Transaction;
  /** An earlier attempt had already moved it, and its answer got lost. */
  isReplay: boolean;
}

/** An answer, not an error: the ledger records it. */
interface DeclinedTransfer {
  status: "DECLINED";
  transactionId: Uuid;
  requested: Rupiah;
  available: Rupiah;
  detail: string;
  /** This is what the ledger had said to an earlier attempt. */
  isReplay: boolean;
}

export type TransferResult = PostedPayment | DeclinedTransfer;

/** Every query key begins with nothing. */
const EVERYTHING: QueryKey = [];

export function useCreateWallet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (wallet: NewWallet): Promise<Wallet> => read(api.POST("/api/v1/wallets", { body: wallet })),
    onSettled: (_, error) =>
      refreshAfter(error, queryClient, [queryKeys.walletList, queryKeys.reconciliation, queryKeys.activity]),
  });
}

/** Repeating a top-up with the same input after an unclear outcome is safe, see {@link submitOnce}. */
export function useTopUp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ walletId, amount }: TopUp) =>
      submitOnce({ walletId, amount }, (attempt) =>
        readPayment(
          attempt,
          api.POST("/api/v1/wallets/{id}/top-ups", {
            params: { path: { id: walletId }, header: { "Idempotency-Key": attempt.idempotencyKey } },
            body: { amount },
          }),
        ),
      ),
    onSettled: (_, error, { walletId }) => refreshAfter(error, queryClient, movedMoneyOf(walletId)),
  });
}

/** Repeating a transfer with the same input after an unclear outcome is safe, see {@link submitOnce}. */
export function useTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ sourceWalletId, destinationWalletId, amount, note }: Transfer) => {
      const transfer = { sourceWalletId, destinationWalletId, amount, note };
      const send = () => submitOnce(transfer, (attempt) => sendTransfer(transfer, attempt));
      const answer = await send();
      // Only now it is known that the earlier attempt was declined. The wallet may have enough money in the meantime, so this
      // attempt gets a key and a decision of its own.
      return answer.status === "DECLINED" && answer.isReplay ? send() : answer;
    },
    // Declined transfers are part of the history as well.
    onSettled: (_, error, { sourceWalletId, destinationWalletId }) =>
      refreshAfter(error, queryClient, movedMoneyOf(sourceWalletId, destinationWalletId)),
  });
}

async function sendTransfer(transfer: Transfer, attempt: Attempt): Promise<TransferResult> {
  try {
    return await readPayment(
      attempt,
      api.POST("/api/v1/transfers", {
        params: { header: { "Idempotency-Key": attempt.idempotencyKey } },
        body: transfer,
      }),
    );
  } catch (error) {
    if (error instanceof ApiError && error.problem.code === "INSUFFICIENT_FUNDS") {
      const { transactionId, requested, available, detail } = error.problem;
      if (transactionId !== undefined && requested !== undefined && available !== undefined) {
        const isReplay = isReplayed(attempt, error.headers);
        return { status: "DECLINED", transactionId, requested, available, detail, isReplay };
      }
    }
    throw error;
  }
}

async function readPayment(
  attempt: Attempt,
  call: Promise<{ data?: Transaction; response: Response }>,
): Promise<PostedPayment> {
  const transaction = await read(call);
  const { response } = await call;
  return { status: "POSTED", transaction, isReplay: isReplayed(attempt, response.headers) };
}

/** When a connection breaks, some browsers send a request twice without telling anybody. That is still the first attempt. */
function isReplayed({ isRepetition }: Attempt, headers: Headers) {
  return isRepetition && headers.get("Idempotency-Replayed") === "true";
}

export function useRunSimulation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: SimulationRequest): Promise<SimulationRun> =>
      read(api.POST("/api/v1/sandbox/simulations", { body: request })),
    // Too many simulations at once. This one has not started, and the others usually end within a moment.
    retry: (failures, error: Error) =>
      failures < 2 && error instanceof ApiError && error.problem.status === 429,
    retryDelay,
    onSuccess: (run) => {
      queryClient.setQueryData(queryKeys.run(run.id), run);
    },
    // The wallets of a run are its own, so the wallets of the user did not change.
    onSettled: (_, error) =>
      refreshAfter(error, queryClient, [
        queryKeys.transactionSearch,
        queryKeys.reconciliation,
        queryKeys.activity,
      ]),
  });
}

/** Only the request. `useSession().resetSandbox` also leaves the pages that show the old data. */
export function useResetSandbox() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (): Promise<WalletList> => read(api.POST("/api/v1/sandbox/reset", { body: {} })),
    onSuccess: () => {
      queryClient.removeQueries();
    },
    onError: (error) => refreshAfter(error, queryClient, [EVERYTHING]),
  });
}

/** Everything that shows balances or transactions of these wallets. */
function movedMoneyOf(...walletIds: Uuid[]): QueryKey[] {
  return [
    queryKeys.walletList,
    ...walletIds.map(queryKeys.wallet),
    queryKeys.transactionSearch,
    queryKeys.reconciliation,
    queryKeys.activity,
  ];
}

/**
 * Does nothing after a clear refusal, because then nothing has changed. The exception is a wallet that does not exist any more:
 * the page has offered it, so the page is out of date.
 */
function refreshAfter(error: Error | null, queryClient: QueryClient, keys: QueryKey[]) {
  if (error && !isOutcomeUnknown(error) && !hasCode(error, "WALLET_NOT_FOUND")) {
    return;
  }
  for (const queryKey of keys) {
    // Not awaited: the result of the mutation is shown right away.
    void queryClient.invalidateQueries({ queryKey });
  }
}
