import { FullPageState } from "@/components/states";
import { Button } from "@/components/ui/button";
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

interface StartupPageProps {
  status: StartupStatus;
  /** Leads to the sign-in page. Offered only when demo sessions are the problem, because an account does not need one. */
  onUseAccount?: () => void;
}

/** Takes the place of the pages while nobody knows yet who uses the application. */
export function StartupPage({ status, onUseAccount }: StartupPageProps) {
  return (
    // Fades in late, because most starts are over before anybody could read it.
    <div className="animate-in delay-300 fade-in-0 fill-mode-backwards">
      <FullPageState
        {...MESSAGES[status]}
        busy
        action={
          status === "crowded" && (
            <Button variant="outline" onClick={onUseAccount}>
              Use an account instead
            </Button>
          )
        }
      />
    </div>
  );
}
