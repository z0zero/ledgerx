import { describe, expect, it } from "vitest";
import {
  configurationSummary,
  editableFields,
  isDefault,
  keyNote,
  previewSubtitle,
  scenarioOfSlug,
  scenarioSlug,
  serverErrors,
  simulationRequest,
  validateConfiguration,
} from "@/features/simulation/configuration";
import { previewOf, scenarioOf } from "@/features/simulation/test-support";
import type { Lane, Problem, Scenario, ScenarioId, SimulationConfig } from "@/lib/api/types";

const noConfig: SimulationConfig = {
  startingBalance: null,
  amount: null,
  requestCount: null,
  idempotency: null,
  faultStage: null,
  retryAfterFailure: null,
  driftAmount: null,
};

const balance = { min: 0, max: 1_000_000_000 };
const amount = { min: 1, max: 1_000_000_000 };

const concurrent: Scenario = scenarioOf({
  id: "CONCURRENT_TRANSFERS",
  defaults: {
    ...noConfig,
    startingBalance: 100_000,
    amount: 80_000,
    requestCount: 2,
    idempotency: "UNIQUE_KEYS",
  },
  limits: { startingBalance: balance, amount, requestCount: { min: 2, max: 50 }, driftAmount: null },
});

const duplicates: Scenario = scenarioOf({
  id: "DUPLICATE_REQUESTS",
  defaults: {
    ...noConfig,
    startingBalance: 100_000,
    amount: 25_000,
    requestCount: 5,
    idempotency: "SHARED_KEY",
  },
  limits: { startingBalance: balance, amount, requestCount: { min: 2, max: 50 }, driftAmount: null },
  options: {
    idempotency: ["SHARED_KEY", "SHARED_KEY_CHANGED_AMOUNT", "UNIQUE_KEYS"],
    faultStage: [],
    retryAfterFailure: false,
  },
});

const crash: Scenario = scenarioOf({
  id: "FAILED_TRANSACTION",
  defaults: {
    ...noConfig,
    startingBalance: 100_000,
    amount: 40_000,
    faultStage: "AFTER_DEBIT",
    retryAfterFailure: false,
  },
  limits: { startingBalance: balance, amount, requestCount: null, driftAmount: null },
  options: { idempotency: [], faultStage: ["AFTER_DEBIT", "BEFORE_COMMIT"], retryAfterFailure: true },
});

const reconciliation: Scenario = scenarioOf({
  id: "LEDGER_RECONCILIATION",
  defaults: { ...noConfig, startingBalance: 100_000, amount: 5_000, requestCount: 20, driftAmount: 0 },
  limits: { startingBalance: balance, amount, requestCount: { min: 2, max: 50 }, driftAmount: balance },
});

describe("editableFields", () => {
  it.each([
    [concurrent, ["startingBalance", "amount", "requestCount"]],
    [duplicates, ["startingBalance", "amount", "requestCount", "idempotency"]],
    [crash, ["startingBalance", "amount", "faultStage", "retryAfterFailure"]],
    [reconciliation, ["startingBalance", "amount", "requestCount", "driftAmount"]],
    [scenarioOf({ id: "UNAUTHORIZED_ACCESS" }), []],
  ])("offers what the server allows for $id", (scenario, names) => {
    expect(editableFields(scenario).map((field) => field.name)).toEqual(names);
  });

  it("names the limit of the sandbox", () => {
    expect(editableFields(concurrent)).toContainEqual({
      name: "requestCount",
      control: "stepper",
      label: "Concurrent requests",
      hint: "Sandbox limit: 50 requests",
      range: { min: 2, max: 50 },
    });
  });

  it("speaks of an amount per request only when there are several", () => {
    const labelOf = (scenario: Scenario) =>
      editableFields(scenario).find((field) => field.name === "amount")?.label;
    expect(labelOf(concurrent)).toBe("Amount per request");
    expect(labelOf(crash)).toBe("Amount");
  });

  it("offers only the choices of the server", () => {
    const options = { ...duplicates.options, idempotency: ["SHARED_KEY" as const] };
    const field = editableFields({ ...duplicates, options }).find(({ name }) => name === "idempotency");
    expect(field).toMatchObject({ choices: [{ value: "SHARED_KEY" }] });
  });

  it("explains the keys where they cannot be chosen", () => {
    expect(keyNote(concurrent)).toBe("Each request uses a unique key.");
    expect(keyNote(duplicates)).toBeUndefined();
    expect(keyNote(crash)).toBeUndefined();
  });
});

describe("validateConfiguration", () => {
  it("accepts the defaults and the limits themselves", () => {
    for (const scenario of [concurrent, duplicates, crash, reconciliation]) {
      expect(validateConfiguration(scenario.defaults, scenario)).toEqual({});
    }
    const extremes = { ...concurrent.defaults, startingBalance: 0, amount: 1_000_000_000, requestCount: 50 };
    expect(validateConfiguration(extremes, concurrent)).toEqual({});
  });

  it("says what an input accepts", () => {
    const config = { ...concurrent.defaults, startingBalance: 1_000_000_001, amount: 0, requestCount: 51 };
    expect(validateConfiguration(config, concurrent)).toEqual({
      startingBalance: "Enter a balance between Rp0 and Rp1.000.000.000.",
      amount: "Enter an amount between Rp1 and Rp1.000.000.000.",
      requestCount: "Enter a number between 2 and 50.",
    });
  });

  it("asks for inputs that are empty or not a whole number", () => {
    const config = { ...duplicates.defaults, amount: null, requestCount: 2.5, idempotency: null };
    expect(validateConfiguration(config, duplicates)).toEqual({
      amount: "Enter an amount between Rp1 and Rp1.000.000.000.",
      requestCount: "Enter a number between 2 and 50.",
      idempotency: "Choose one of the options.",
    });
  });
});

describe("serverErrors", () => {
  const problem: Problem = {
    type: "urn:ledgerx:problem:validation-failed",
    title: "Validation failed",
    status: 400,
    detail: "The request is invalid.",
    instance: "/api/v1/sandbox/simulations",
    code: "VALIDATION_FAILED",
    requestId: "req_7k2m9qx4hd3w",
  };

  it("puts messages next to the inputs they belong to", () => {
    const errors = [
      { field: "config.amount", message: "must be at least 1" },
      { field: "config.driftAmount", message: "is not supported by this scenario" },
      { field: "scenario", message: "must not be null" },
    ];
    expect(serverErrors({ ...problem, errors }, concurrent)).toEqual({ amount: "must be at least 1" });
  });

  it("is empty for problems without field errors", () => {
    expect(serverErrors(problem, concurrent)).toEqual({});
  });
});

describe("requests", () => {
  it("sends only what the scenario supports", () => {
    expect(simulationRequest({ ...concurrent.defaults, requestCount: 50 }, concurrent)).toEqual({
      scenario: "CONCURRENT_TRANSFERS",
      config: { startingBalance: 100_000, amount: 80_000, requestCount: 50 },
    });
  });

  it("knows the defaults", () => {
    expect(isDefault({ ...concurrent.defaults }, concurrent)).toBe(true);
    expect(isDefault({ ...concurrent.defaults, requestCount: 3 }, concurrent)).toBe(false);
  });
});

describe("summaries", () => {
  const forward = (count: number, value: number | null): Lane => ({
    direction: "SOURCE_TO_DESTINATION",
    count,
    amount: value,
  });
  const backward = (count: number, value: number): Lane => ({
    direction: "DESTINATION_TO_SOURCE",
    count,
    amount: value,
  });

  it.each<[Lane[], string]>([
    [[forward(2, 80_000)], "2 requests × Rp80.000"],
    [[forward(1, 25_000)], "1 request × Rp25.000"],
    [[forward(10, 5_000), backward(10, 5_000)], "20 requests × Rp5.000"],
    [[forward(1, 25_000), forward(4, 26_000)], "5 requests"],
    [[forward(2, null), forward(3, 50_000)], "5 requests"],
    [[], "0 requests"],
  ])("summarizes %o as %s", (lanes, summary) => {
    expect(configurationSummary(previewOf({ scenario: "CONCURRENT_TRANSFERS", lanes }))).toBe(summary);
  });

  it.each<[ScenarioId, Lane[], Partial<SimulationConfig>, string]>([
    ["CONCURRENT_TRANSFERS", [forward(50, 10_000)], {}, "50 requests from the same wallet"],
    ["NORMAL_TRANSFER", [forward(1, 25_000)], {}, "One transfer from Wallet A to Wallet B"],
    ["INSUFFICIENT_BALANCE", [forward(1, 80_000)], {}, "One transfer from Wallet A to Wallet B"],
    [
      "DUPLICATE_REQUESTS",
      [forward(5, 25_000)],
      { idempotency: "SHARED_KEY" },
      "5 requests with the same key",
    ],
    [
      "DUPLICATE_REQUESTS",
      [forward(1, 25_000), forward(1, 26_000)],
      { idempotency: "SHARED_KEY_CHANGED_AMOUNT" },
      "One payment and 1 altered retry",
    ],
    [
      "DUPLICATE_REQUESTS",
      [forward(5, 25_000)],
      { idempotency: "UNIQUE_KEYS" },
      "5 requests, each with its own key",
    ],
    [
      "FAILED_TRANSACTION",
      [forward(1, 40_000)],
      { faultStage: "AFTER_DEBIT", retryAfterFailure: false },
      "One transfer that crashes after the debit",
    ],
    [
      "FAILED_TRANSACTION",
      [forward(2, 40_000)],
      { faultStage: "BEFORE_COMMIT", retryAfterFailure: true },
      "One transfer that crashes before the commit, then a retry",
    ],
    [
      "UNAUTHORIZED_ACCESS",
      [forward(2, null), forward(3, 50_000)],
      {},
      "5 attempts to reach another user's wallet",
    ],
    [
      "LEDGER_RECONCILIATION",
      [forward(10, 5_000), backward(10, 5_000)],
      { driftAmount: 0 },
      "20 transfers in both directions",
    ],
    [
      "LEDGER_RECONCILIATION",
      [forward(10, 5_000), backward(10, 5_000)],
      { driftAmount: 5_000 },
      "20 transfers in both directions, then a tampered balance",
    ],
  ])("tells what a changed %s does", (scenario, lanes, config, subtitle) => {
    expect(previewSubtitle(previewOf({ scenario, lanes, config }))).toBe(subtitle);
  });
});

describe("slugs", () => {
  it("translates scenarios to URLs and back", () => {
    const scenarios = [concurrent, duplicates];
    expect(scenarioSlug("CONCURRENT_TRANSFERS")).toBe("concurrent-transfers");
    expect(scenarioOfSlug("duplicate-requests", scenarios)).toBe(duplicates);
    expect(scenarioOfSlug("something-else", scenarios)).toBeUndefined();
    expect(scenarioOfSlug(null, scenarios)).toBeUndefined();
  });
});
