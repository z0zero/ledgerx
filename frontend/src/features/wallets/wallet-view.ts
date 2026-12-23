import type { Uuid } from "@/lib/api/types";

/** What the address of the page says. */
export interface WalletView {
  /** Null as long as nobody has chosen a wallet. */
  walletId: Uuid | null;
  /** Page of the history. Starts at 0, while the address counts from 1. */
  page: number;
}

/** The server knows no page behind this one. */
const LAST_PAGE = 100_000;

/** Whatever makes no sense is read as if it were not there. */
export function readView(params: URLSearchParams): WalletView {
  const number = /^\d+$/.test(params.get("page") ?? "") ? Number(params.get("page")) : 1;
  return {
    walletId: params.get("wallet"),
    page: number >= 1 && number <= LAST_PAGE ? number - 1 : 0,
  };
}

/** The search part of the address. The defaults are left out, so the plain address stays plain. */
export function searchOf({ walletId, page = 0 }: Partial<WalletView>) {
  const params = new URLSearchParams();
  if (walletId) {
    params.set("wallet", walletId);
  }
  if (page > 0) {
    params.set("page", String(page + 1));
  }
  return params.toString();
}
