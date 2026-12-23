import { describe, expect, it } from "vitest";
import { playgroundPath, readAddress } from "@/features/simulation/playground-address";

const RUN = "0198f0c2-7f3e-7c11-9d52-2f6f0f3f8a01";

const read = (search: string) => readAddress(new URLSearchParams(search));

describe("readAddress", () => {
  it("reads what playgroundPath has written", () => {
    const address = { scenario: "normal-transfer", run: RUN, request: 2 };
    expect(read(playgroundPath(address).split("?")[1] ?? "")).toEqual(address);
  });

  it.each(["", "run=", "run=42", `run=${RUN}0`, "run=../wallets"])("ignores %j", (search) => {
    expect(read(search)).toEqual({});
  });

  it.each(["0", "-1", "1.5", "b", "", "1e30"])("ignores the request %j", (request) => {
    expect(read(`run=${RUN}&request=${request}`)).toEqual({ run: RUN });
  });

  it("ignores a request without the run that it belongs to", () => {
    expect(read("scenario=normal-transfer&request=2")).toEqual({ scenario: "normal-transfer" });
  });
});

describe("playgroundPath", () => {
  it("only names what differs from the default view", () => {
    expect(playgroundPath()).toBe("/playground");
    expect(playgroundPath({ run: RUN })).toBe(`/playground?run=${RUN}`);
  });
});
