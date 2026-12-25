import { serverErrors, type ConfigurationErrors } from "@/features/simulation/configuration";
import { ApiError } from "@/lib/api/client";
import type { Scenario } from "@/lib/api/types";

/** What the server says about single inputs. Empty for every other kind of failure. */
export function fieldErrorsOf(error: unknown, scenario: Scenario): ConfigurationErrors {
  return error instanceof ApiError ? serverErrors(error.problem, scenario) : {};
}
