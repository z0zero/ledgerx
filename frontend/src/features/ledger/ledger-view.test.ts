import { describe, expect, it } from "vitest";
import {
  everything,
  isFiltered,
  requestOf,
  searchOf,
  viewOf,
  withFilter,
  type LedgerView,
} from "@/features/ledger/ledger-view";

const RUN = "01a2a208-c0f4-7fbf-9183-ac168d903e2b";
const ACCOUNT = "01a2a208-c102-70c0-b182-c62aa5f8ebd1";
const TRANSACTION = "01a2a208-c22b-7208-ab77-a5f95bdd8580";

const read = (search: string) => viewOf(new URLSearchParams(search));

const filtered: LedgerView = {
  type: "TOP_UP",
  status: "DECLINED",
  source: "SIMULATIONS",
  query: "rent & more",
  run: RUN,
  account: ACCOUNT,
  page: 1,
  transaction: TRANSACTION,
};

describe("the URL of a view", () => {
  it("names everything in lower case and counts pages from 1", () => {
    expect(searchOf(filtered)).toBe(
      "type=top-up&status=declined&source=simulations&query=rent+%26+more" +
        `&run=${RUN}&account=${ACCOUNT}&page=2&tx=${TRANSACTION}`,
    );
  });

  it("leaves out defaults", () => {
    expect(searchOf(everything)).toBe("");
  });

  it.each([filtered, everything, { ...everything, query: "rent " }])("leads back to the view", (view) => {
    expect(read(searchOf(view))).toEqual(view);
  });

  it.each([
    "type=refund&status=DECLINED&source=all",
    "run=3&account=wallet-a&tx=../wallets",
    "page=0",
    "page=1",
    "page=-2",
    "page=1.5",
    "page=two",
    "page=9999999999",
    "query=line%0Abreak",
    `query=${"a".repeat(141)}`,
  ])("shows everything for %s", (search) => {
    expect(read(search)).toEqual(everything);
  });
});

describe("filters", () => {
  it("start at the first page and keep the open transaction", () => {
    expect(withFilter(filtered, { status: undefined })).toEqual({ ...filtered, status: undefined, page: 0 });
  });

  it("do not include the page and the open transaction", () => {
    expect(isFiltered({ ...everything, page: 3, transaction: TRANSACTION })).toBe(false);
    expect(isFiltered({ ...everything, query: "  " })).toBe(false);
    expect(isFiltered({ ...everything, query: "rent" })).toBe(true);
    expect(isFiltered({ ...everything, account: ACCOUNT })).toBe(true);
  });

  it("are sent without the space around the search text", () => {
    expect(requestOf({ ...filtered, query: " rent " })).toEqual({
      type: "TOP_UP",
      status: "DECLINED",
      source: "SIMULATIONS",
      query: "rent",
      runId: RUN,
      accountId: ACCOUNT,
      page: 1,
      size: 20,
    });
    expect(requestOf({ ...everything, query: " " }).query).toBeUndefined();
  });
});
