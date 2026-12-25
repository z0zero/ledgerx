import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fieldErrorsOf } from "@/features/playground/field-errors";
import { useSettled } from "@/features/playground/use-settled";
import { hasErrors, simulationRequest } from "@/features/simulation/configuration";
import { simulationPreviewQuery } from "@/lib/api/queries";
import type { Scenario, SimulationConfig } from "@/lib/api/types";

const PAUSE_IN_TYPING_MS = 250;

/**
 * What the server expects from a configuration. The last plan stays until there is a new one, also when the server refuses the
 * configuration.
 */
export function usePlan(config: SimulationConfig, scenario: Scenario, isEditing: boolean) {
  // Its identity tells whether something has changed since the last pause.
  const request = useMemo(() => simulationRequest(config, scenario), [config, scenario]);
  const settled = useSettled(request, PAUSE_IN_TYPING_MS);
  const isTyping = isEditing && settled.scenario === request.scenario;
  const { data, error, refetch } = useQuery(simulationPreviewQuery(isTyping ? settled : request));

  const [latest, setLatest] = useState(data);
  if (data && data !== latest) {
    setLatest(data);
  }
  const refusals = fieldErrorsOf(error, scenario);
  const last = hasErrors(refusals) && latest?.scenario === scenario.id ? latest : undefined;
  const preview = data ?? last;
  return { preview, refusals, error: preview ? null : error, retry: () => void refetch() };
}
