import { expect, it } from "vitest";
import { readView, searchOf } from "@/features/wallets/wallet-view";

it.each([
  ["", { walletId: null, page: 0 }],
  ["wallet=a", { walletId: "a", page: 0 }],
  ["wallet=a&page=3", { walletId: "a", page: 2 }],
])("reads %j and writes it again", (search, view) => {
  expect(readView(new URLSearchParams(search))).toEqual(view);
  expect(searchOf(view)).toBe(search);
});

it.each(["0", "-1", "1.5", "two", "1e3", "", "100001", "9".repeat(400)])(
  "shows the first page for page=%s",
  (page) => {
    expect(readView(new URLSearchParams({ wallet: "a", page }))).toEqual({ walletId: "a", page: 0 });
  },
);

it("reads an empty wallet as none", () => {
  expect(readView(new URLSearchParams("wallet=")).walletId).toBeFalsy();
});
