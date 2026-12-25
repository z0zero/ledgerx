import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatCount,
  formatDuration,
  formatRupiah,
  formatShare,
  formatSignedRupiah,
  formatTime,
  formatUptime,
  parseRupiah,
  pluralize,
} from "@/lib/format";

describe("amounts", () => {
  it.each([
    [0, "Rp0"],
    [999, "Rp999"],
    [1_000, "Rp1.000"],
    [100_000, "Rp100.000"],
    [1_000_000_000, "Rp1.000.000.000"],
    [Number.MAX_SAFE_INTEGER, "Rp9.007.199.254.740.991"],
    [-5_000, "\u2212Rp5.000"],
  ])("formats %d as %s", (amount, text) => {
    expect(formatRupiah(amount)).toBe(text);
  });

  it("shows the direction of a movement", () => {
    expect(formatSignedRupiah(100_000, "IN")).toBe("+Rp100.000");
    expect(formatSignedRupiah(25_000, "OUT")).toBe("\u2212Rp25.000");
  });

  it("reads typed and pasted amounts", () => {
    expect(parseRupiah("100.000")).toBe(100_000);
    expect(parseRupiah("Rp 1.250")).toBe(1_250);
    expect(parseRupiah("007")).toBe(7);
    expect(parseRupiah("")).toBeNull();
    expect(parseRupiah("Rp")).toBeNull();
  });
});

describe("counts, durations and shares", () => {
  it("groups large counts without looking like a decimal number", () => {
    expect(formatCount(1_234_567)).toBe("1\u202f234\u202f567");
    expect(pluralize(1, "request")).toBe("1 request");
    expect(pluralize(50, "request")).toBe("50 requests");
    expect(pluralize(2, "ledger entry", "ledger entries")).toBe("2 ledger entries");
  });

  it.each([
    [0, "0 ms"],
    [4.21, "4.2 ms"],
    [9.96, "10 ms"],
    [42.4, "42 ms"],
    [999.4, "999 ms"],
    [999.6, "1.0 s"],
    [1_340, "1.3 s"],
  ])("formats a duration of %d ms as %s", (duration, text) => {
    expect(formatDuration(duration)).toBe(text);
  });

  it.each([
    [45, "45 s"],
    [720, "12 min"],
    [11_100, "3 h 5 min"],
    [187_200, "2 d 4 h"],
  ])("formats an uptime of %d s as %s", (seconds, text) => {
    expect(formatUptime(seconds)).toBe(text);
  });

  it.each([
    [0, "0%"],
    [0.0004, "<0.1%"],
    [0.004, "0.4%"],
    [0.05, "5%"],
    [0.123, "12%"],
    [1, "100%"],
  ])("formats a share of %d as %s", (share, text) => {
    expect(formatShare(share)).toBe(text);
  });
});

describe("times", () => {
  const now = new Date(2026, 11, 24, 15, 0);

  it("leaves out what the reader already knows", () => {
    expect(formatTime(new Date(2026, 11, 24, 9, 2).toISOString(), now)).toBe("09:02");
    expect(formatTime(new Date(2026, 11, 23, 9, 2).toISOString(), now)).toBe("23 Dec, 09:02");
    expect(formatTime(new Date(2025, 11, 23, 0, 5).toISOString(), now)).toBe("23 Dec 2025, 00:05");
  });

  it("shows the seconds of what changes within a minute", () => {
    expect(formatClock(new Date(2026, 11, 24, 9, 2, 41).toISOString())).toBe("09:02:41");
    expect(formatClock(new Date(2026, 11, 24, 0, 0, 5).toISOString())).toBe("00:00:05");
  });
});
