import { walletsOfPreview } from "@/features/simulation/lanes";
import type {
  FaultStage,
  IdempotencyMode,
  Problem,
  Range,
  Scenario,
  ScenarioId,
  SimulationConfig,
  SimulationPreview,
  SimulationRequest,
} from "@/lib/api/types";
import { formatCount, formatRupiah, pluralize } from "@/lib/format";

/** The name of a scenario in URLs, for example `concurrent-transfers`. */
export function scenarioSlug(id: ScenarioId) {
  return id.toLowerCase().replaceAll("_", "-");
}

/** Undefined for a slug that belongs to none of the scenarios. */
export function scenarioOfSlug(slug: string | null, scenarios: Scenario[]) {
  return scenarios.find((scenario) => scenarioSlug(scenario.id) === slug);
}

interface Choice<T> {
  value: T;
  label: string;
  hint: string;
}

/** An input of the configuration panel. The control tells how to show it, the range what it accepts. */
export type ConfigurationField =
  | {
      name: "startingBalance" | "amount" | "driftAmount";
      control: "money";
      label: string;
      hint?: string;
      range: Range;
    }
  | { name: "requestCount"; control: "stepper"; label: string; hint: string; range: Range }
  | { name: "idempotency"; control: "choice"; label: string; choices: Choice<IdempotencyMode>[] }
  | { name: "faultStage"; control: "choice"; label: string; choices: Choice<FaultStage>[] }
  | { name: "retryAfterFailure"; control: "switch"; label: string; hint: string };

const idempotencyChoices: Choice<IdempotencyMode>[] = [
  { value: "SHARED_KEY", label: "Same key", hint: "Every request is a copy of the same payment." },
  {
    value: "SHARED_KEY_CHANGED_AMOUNT",
    label: "Same key, different amount",
    hint: "The retries reuse the key of the first request but ask for another amount.",
  },
  {
    value: "UNIQUE_KEYS",
    label: "A new key for every request",
    hint: "Shows what happens without this protection.",
  },
];

const faultStageChoices: Choice<FaultStage>[] = [
  {
    value: "AFTER_DEBIT",
    label: "After the debit",
    hint: "The money has left the first wallet and has not reached the second.",
  },
  {
    value: "BEFORE_COMMIT",
    label: "Before the commit",
    hint: "Both ledger entries are written but not saved yet.",
  },
];

const startingBalanceHints: Partial<Record<ScenarioId, string>> = {
  UNAUTHORIZED_ACCESS: "The balance of the other user's wallet.",
  LEDGER_RECONCILIATION: "Each of the two wallets starts with this balance.",
};

/** What can be changed about a scenario, in the order of the panel. Everything else is fixed by the server. */
export function editableFields({ id, limits, options }: Scenario): ConfigurationField[] {
  const fields: ConfigurationField[] = [];
  if (limits.startingBalance) {
    fields.push({
      name: "startingBalance",
      control: "money",
      label: "Starting balance",
      hint: startingBalanceHints[id],
      range: limits.startingBalance,
    });
  }
  if (limits.amount) {
    const label = limits.requestCount ? "Amount per request" : "Amount";
    fields.push({ name: "amount", control: "money", label, range: limits.amount });
  }
  if (limits.requestCount) {
    fields.push({
      name: "requestCount",
      control: "stepper",
      label: "Concurrent requests",
      hint: `Sandbox limit: ${pluralize(limits.requestCount.max, "request")}`,
      range: limits.requestCount,
    });
  }
  if (options.idempotency.length > 0) {
    const choices = idempotencyChoices.filter(({ value }) => options.idempotency.includes(value));
    fields.push({ name: "idempotency", control: "choice", label: "Idempotency keys", choices });
  }
  if (options.faultStage.length > 0) {
    const choices = faultStageChoices.filter(({ value }) => options.faultStage.includes(value));
    fields.push({ name: "faultStage", control: "choice", label: "Crash point", choices });
  }
  if (options.retryAfterFailure) {
    fields.push({
      name: "retryAfterFailure",
      control: "switch",
      label: "Retry after the crash",
      hint: "Sends the same request again with the same key.",
    });
  }
  if (limits.driftAmount) {
    fields.push({
      name: "driftAmount",
      control: "money",
      label: "Simulated tampering",
      hint: "Added to a stored balance without a ledger entry and rolled back afterwards. Rp0 turns it off.",
      range: limits.driftAmount,
    });
  }
  return fields;
}

/** For scenarios that send many requests and leave no choice about their keys. */
export function keyNote({ limits, options }: Scenario) {
  return limits.requestCount && options.idempotency.length === 0
    ? "Each request uses a unique key."
    : undefined;
}

export function isDefault(config: SimulationConfig, { defaults }: Scenario) {
  const names = Object.keys(defaults) as (keyof SimulationConfig)[];
  return names.every((name) => config[name] === defaults[name]);
}

/** The server refuses fields that a scenario does not support, so only the editable ones are sent. */
export function simulationRequest(config: SimulationConfig, scenario: Scenario): SimulationRequest {
  const entries = editableFields(scenario).map(({ name }) => [name, config[name]]);
  return { scenario: scenario.id, config: Object.fromEntries(entries) as Partial<SimulationConfig> };
}

/** One message per input that cannot be sent as it is. */
export type ConfigurationErrors = Partial<Record<keyof SimulationConfig, string>>;

export function hasErrors(errors: ConfigurationErrors) {
  return Object.keys(errors).length > 0;
}

export function validateConfiguration(config: SimulationConfig, scenario: Scenario) {
  const errors: ConfigurationErrors = {};
  for (const field of editableFields(scenario)) {
    const message = messageFor(field, config);
    if (message) {
      errors[field.name] = message;
    }
  }
  return errors;
}

function messageFor(field: ConfigurationField, config: SimulationConfig) {
  switch (field.control) {
    case "money": {
      const { min, max } = field.range;
      const noun = field.name === "startingBalance" ? "a balance" : "an amount";
      return isWithin(config[field.name], field.range)
        ? undefined
        : `Enter ${noun} between ${formatRupiah(min)} and ${formatRupiah(max)}.`;
    }
    case "stepper": {
      const { min, max } = field.range;
      return isWithin(config[field.name], field.range)
        ? undefined
        : `Enter a number between ${formatCount(min)} and ${formatCount(max)}.`;
    }
    case "choice":
      return config[field.name] === null ? "Choose one of the options." : undefined;
    case "switch":
      return undefined;
  }
}

function isWithin(value: number | null, { min, max }: Range) {
  return value !== null && Number.isInteger(value) && value >= min && value <= max;
}

/**
 * The messages of the server for the inputs of a scenario. Empty when the problem has nothing to do with them, so the page has to
 * show the problem itself.
 */
export function serverErrors(problem: Problem, scenario: Scenario) {
  const errors: ConfigurationErrors = {};
  for (const { name } of editableFields(scenario)) {
    const error = problem.errors?.find(({ field }) => field === `config.${name}`);
    if (error) {
      errors[name] = error.message;
    }
  }
  return errors;
}

/** `2 requests × Rp80.000`, or only the number of requests when their amounts differ. */
export function configurationSummary({ requestCount, lanes }: SimulationPreview) {
  const requests = pluralize(requestCount, "request");
  const [amount, ...others] = new Set(lanes.map((lane) => lane.amount));
  return amount === undefined || amount === null || others.length > 0
    ? requests
    : `${requests} × ${formatRupiah(amount)}`;
}

/** Tells what a changed configuration does, where the question of the scenario may no longer fit. */
export function previewSubtitle(preview: SimulationPreview) {
  const { scenario, config, requestCount } = preview;
  const { source, destination } = walletsOfPreview(preview);
  switch (scenario) {
    case "NORMAL_TRANSFER":
    case "INSUFFICIENT_BALANCE":
      return `One transfer from ${source.name} to ${destination.name}`;
    case "CONCURRENT_TRANSFERS":
      return `${pluralize(requestCount, "request")} from the same wallet`;
    case "DUPLICATE_REQUESTS":
      return duplicatesSubtitle(requestCount, config.idempotency);
    case "FAILED_TRANSACTION": {
      const moment = config.faultStage === "BEFORE_COMMIT" ? "before the commit" : "after the debit";
      return `One transfer that crashes ${moment}${config.retryAfterFailure ? ", then a retry" : ""}`;
    }
    case "UNAUTHORIZED_ACCESS":
      return `${pluralize(requestCount, "attempt")} to reach another user's wallet`;
    case "LEDGER_RECONCILIATION":
      return `${pluralize(requestCount, "transfer")} in both directions${config.driftAmount ? ", then a tampered balance" : ""}`;
  }
}

function duplicatesSubtitle(requestCount: number, idempotency: IdempotencyMode | null) {
  switch (idempotency) {
    case "SHARED_KEY_CHANGED_AMOUNT":
      return `One payment and ${pluralize(requestCount - 1, "altered retry", "altered retries")}`;
    case "UNIQUE_KEYS":
      return `${pluralize(requestCount, "request")}, each with its own key`;
    default:
      return `${pluralize(requestCount, "request")} with the same key`;
  }
}
