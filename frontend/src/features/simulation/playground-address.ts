import type { Uuid } from "@/lib/api/types";

/** What the playground shows. Every part is optional, because an address can come from anywhere. */
export interface PlaygroundAddress {
  /** The slug of a scenario. */
  scenario?: string;
  run?: Uuid;
  /** The sequence of the request whose details are open. It belongs to the run. */
  request?: number;
}

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** Leaves out what cannot be right, so the server is never asked for it. */
export function readAddress(params: URLSearchParams): PlaygroundAddress {
  const scenario = params.get("scenario") ?? undefined;
  const run = params.get("run");
  if (run === null || !UUID.test(run)) {
    return { scenario };
  }
  const request = Number(params.get("request"));
  return { scenario, run, request: Number.isSafeInteger(request) && request > 0 ? request : undefined };
}

export function playgroundPath({ scenario, run, request }: PlaygroundAddress = {}) {
  const params = new URLSearchParams();
  if (scenario !== undefined) {
    params.set("scenario", scenario);
  }
  if (run !== undefined) {
    params.set("run", run);
  }
  if (request !== undefined) {
    params.set("request", String(request));
  }
  return params.size === 0 ? "/playground" : `/playground?${params.toString()}`;
}
