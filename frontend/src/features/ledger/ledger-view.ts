import type { TransactionFilter } from "@/lib/api/queries";
import type { TransactionSource, TransactionStatus, TransactionType, Uuid } from "@/lib/api/types";

/** What the page shows. All of it is in the URL, so reloading, going back and sharing a link work. */
export interface LedgerView {
  type?: TransactionType;
  status?: TransactionStatus;
  source?: Exclude<TransactionSource, "ALL">;
  /** As it was typed. */
  query: string;
  /** Only the transactions of this simulation run. */
  run?: Uuid;
  /** Only the transactions that debit or credit this account. */
  account?: Uuid;
  /** Starts at 0, like the pages of the API. The URL counts from 1, like people do. */
  page: number;
  /** The transaction whose details are open. */
  transaction?: Uuid;
}

export const everything: LedgerView = { query: "", page: 0 };

const PAGE_SIZE = 20;

// The limits of the API. Whatever is beyond them never becomes a request.
const LAST_PAGE = 100_000;
export const LONGEST_QUERY = 140;

const types: TransactionType[] = ["TRANSFER", "TOP_UP"];
const statuses: TransactionStatus[] = ["POSTED", "DECLINED"];
const sources: Exclude<TransactionSource, "ALL">[] = ["WALLETS", "SIMULATIONS"];

/** Leaves out everything that means nothing, for example a status that does not exist. */
export function viewOf(params: URLSearchParams): LedgerView {
  return {
    type: optionOf(types, params.get("type")),
    status: optionOf(statuses, params.get("status")),
    source: optionOf(sources, params.get("source")),
    query: queryOf(params.get("query") ?? ""),
    run: idOf(params.get("run")),
    account: idOf(params.get("account")),
    page: pageOf(params.get("page") ?? ""),
    transaction: idOf(params.get("tx")),
  };
}

/** The opposite of {@link viewOf}, without a question mark. Defaults are left out. */
export function searchOf({ type, status, source, query, run, account, page, transaction }: LedgerView) {
  const params = Object.entries({
    type: type && slugOf(type),
    status: status && slugOf(status),
    source: source && slugOf(source),
    query,
    run,
    account,
    page: page > 0 ? String(page + 1) : undefined,
    tx: transaction,
  }).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return new URLSearchParams(params).toString();
}

/** Other filters give other results, so they begin at their first page. */
export function withFilter(view: LedgerView, change: Partial<LedgerView>): LedgerView {
  return { ...view, page: 0, ...change };
}

export function isFiltered({ type, status, source, query, run, account }: LedgerView) {
  return Boolean(type ?? status ?? source ?? run ?? account) || query.trim() !== "";
}

export function requestOf({ type, status, source, query, run, account, page }: LedgerView) {
  return {
    type,
    status,
    source,
    query: query.trim() || undefined,
    runId: run,
    accountId: account,
    page,
    size: PAGE_SIZE,
  } satisfies TransactionFilter;
}

function slugOf(option: string) {
  return option.toLowerCase().replace("_", "-");
}

function optionOf<Option extends string>(options: Option[], slug: string | null) {
  return options.find((option) => slugOf(option) === slug);
}

function queryOf(text: string) {
  return text.length <= LONGEST_QUERY && !/\p{Cc}/u.test(text) ? text : "";
}

function idOf(text: string | null) {
  return text && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(text) ? text : undefined;
}

function pageOf(text: string) {
  const page = /^\d+$/.test(text) ? Number(text) - 1 : 0;
  return page >= 0 && page <= LAST_PAGE ? page : 0;
}
