import { FullPageState } from "@/components/states";
import type { Obstacle } from "@/features/auth/bootstrap";

export type StartupStatus = "starting" | Obstacle;

const MESSAGES: Record<StartupStatus, { title: string; detail: string }> = {
  starting: {
    title: "Starting LedgerX",
    detail: "Your session will be ready in a moment.",
  },
  unreachable: {
    title: "LedgerX is unavailable right now",
    detail: "The server may still be starting. This page keeps trying and continues by itself.",
  },
  crowded: {
    title: "Too many visitors right now",
    detail: "Demo sessions are limited per minute. Yours starts by itself as soon as there is room.",
  },
};

/** For the moment in which the first page itself is still being loaded. */
export function StartingPage() {
  return <StartupPage status="starting" />;
}

/** Takes the place of the pages while nobody knows yet who uses the application. */
export function StartupPage({ status }: { status: StartupStatus }) {
  return (
    // Fades in late, because most starts are over before anybody could read it.
    <div className="animate-in delay-300 fade-in-0 fill-mode-backwards">
      <FullPageState {...MESSAGES[status]} busy />
    </div>
  );
}
