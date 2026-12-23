import { describe, expect, it } from "vitest";
import { describeFailure, parseCredentials, parseNewAccount } from "@/features/auth/account-forms";
import { ApiError, BackendUnreachableError } from "@/lib/api/client";

const account = { displayName: "Ayu Lestari", email: "ayu@example.com", password: "correct horse" };

describe("the fields of an account", () => {
  it("are sent without the spaces around them, except for the password", () => {
    const typed = { displayName: " Ayu Lestari ", email: " ayu@example.com ", password: " correct horse " };
    expect(parseNewAccount(typed).input).toEqual({ ...account, password: " correct horse " });
    expect(parseCredentials(typed).input).toEqual({ email: account.email, password: " correct horse " });
  });

  it.each([
    "",
    "ayu",
    "ayu@",
    "@example.com",
    "ayu lestari@example.com",
    "ayu@example.com, budi@example.com",
  ])("need more than %j as an address", (email) => {
    expect(parseNewAccount({ ...account, email }).errors?.email).toBe("Enter a valid email address.");
    expect(parseCredentials({ ...account, email }).errors?.email).toBe("Enter a valid email address.");
  });

  it.each([
    ["123456789", "Use at least 10 characters."],
    // 9 characters, although JavaScript counts 18 and the hash function 36.
    ["\u{1F511}".repeat(9), "Use at least 10 characters."],
    ["1234567890", undefined],
    ["a".repeat(72), undefined],
    ["a".repeat(73), /^Use at most 72 characters\./],
    // 37 characters, but 74 bytes. A longer input would be cut off without a word by the hash function of the server.
    ["é".repeat(37), /^Use at most 72 characters\. Accented letters/],
  ])("measure the new password %j like the server does", (password, message) => {
    const error = parseNewAccount({ ...account, password }).errors?.password;
    if (message === undefined) {
      expect(error).toBeUndefined();
    } else {
      expect(error).toMatch(message);
    }
  });

  it("do not judge the length of a password that exists already", () => {
    expect(parseCredentials({ ...account, password: "short" }).input).toBeDefined();
  });
});

describe("a failed attempt", () => {
  const refusal = (retryAfterMs?: number) =>
    new ApiError(
      {
        type: "urn:ledgerx:problem:rate-limited",
        title: "Too many requests",
        status: 429,
        detail: "Try again later.",
        instance: "/api/v1/auth/login",
        code: "RATE_LIMITED",
        requestId: "req_1",
      },
      retryAfterMs,
    );

  it.each([
    [1_000, "1 second"],
    [59_000, "59 seconds"],
    [60_000, "1 minute"],
    [61_000, "2 minutes"],
    [900_000, "15 minutes"],
  ])("says how long %d ms are", (waitMs, wait) => {
    expect(describeFailure(refusal(waitMs))).toBe(
      `Try again later. The next attempt is possible in ${wait}.`,
    );
  });

  it("promises no time that the server did not name", () => {
    expect(describeFailure(refusal())).toBe("Try again later.");
    expect(describeFailure(new BackendUnreachableError())).toMatch(/could not be reached/);
  });
});
