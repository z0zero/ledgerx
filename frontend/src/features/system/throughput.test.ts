import { describe, expect, it } from "vitest";
import { metricsOf, quietMetrics } from "@/features/system/metrics-fixture";
import { busiestStep, formatRate, moveByKey, summarize } from "@/features/system/throughput";

const { series } = metricsOf().traffic;

describe("busiestStep", () => {
  it("finds the highest bar, and the first one of equal bars", () => {
    expect(busiestStep(series)).toBe(series[12]);
    expect(busiestStep(series.slice(13))).toBe(series[13]);
  });

  it("finds none without requests", () => {
    expect(busiestStep(quietMetrics().traffic.series)).toBeUndefined();
  });
});

describe("summarize", () => {
  it("names the busiest time and the errors", () => {
    expect(summarize(series, 5)).toBe(
      "The busiest 5 seconds started at 09:01:00 with 12 requests. 1 server error in the whole time.",
    );
  });

  it("does not make up a peak", () => {
    expect(summarize(quietMetrics().traffic.series, 5)).toBe("There were no requests.");
  });
});

describe("moveByKey", () => {
  it.each([
    ["ArrowLeft", 30, 29],
    ["ArrowLeft", 0, 0],
    ["ArrowRight", 30, 31],
    ["ArrowRight", 59, 59],
    ["Home", 30, 0],
    ["End", 30, 59],
  ])("%s leads from %i to %i", (key, from, to) => {
    expect(moveByKey(key, from, 60)).toBe(to);
  });

  it.each(["Tab", "Escape", "a", "ArrowDown"])("leaves %s to the browser", (key) => {
    expect(moveByKey(key, 30, 60)).toBeUndefined();
  });
});

it.each([
  [0, "0"],
  [0.004, "<0.1"],
  [0.0756, "0.1"],
  [2.195, "2.2"],
  [9.94, "9.9"],
  [9.96, "10"],
  [14.4, "14"],
])("formats %d requests per second as %s", (rate, text) => {
  expect(formatRate(rate)).toBe(text);
});
