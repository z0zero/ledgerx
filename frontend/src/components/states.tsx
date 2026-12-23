import type { ReactNode } from "react";
import { LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { LogoMark } from "@/components/logo";
import { StatusDisc } from "@/components/status";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  /** One sentence. */
  title: string;
  /** The one thing to do about it. */
  action?: ReactNode;
}

export function EmptyState({ title, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-6 px-6 py-14 text-center">
      <p className="max-w-xl text-body text-balance text-muted-foreground">{title}</p>
      {action}
    </div>
  );
}

interface ErrorStateProps {
  title: string;
  detail: string;
  /** Finds the request in the logs of the backend. */
  requestId?: string;
  onRetry: () => void;
}

/** Takes the place of content that could not be loaded. */
export function ErrorState({ title, detail, requestId, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-8 gap-y-5 rounded-card border bg-card px-6.5 py-6"
    >
      <div className="flex min-w-0 grow basis-md gap-4.5">
        <StatusDisc tone="danger" icon={TriangleAlert} size="md" />
        <div className="min-w-0">
          <p className="text-body font-medium">{title}</p>
          <p className="text-label text-muted-foreground">{detail}</p>
          {requestId && (
            <p className="mt-2 flex items-center gap-3 text-small text-muted-foreground">
              <span className="min-w-0 wrap-anywhere">
                Request ID <span className="font-mono text-code text-foreground">{requestId}</span>
              </span>
              <CopyButton value={requestId} label="Copy request ID" />
            </p>
          )}
        </div>
      </div>
      <Button
        variant="outline"
        size="compact"
        onClick={(event) => {
          // The button disappears, and the keyboard needs a place to go on from.
          event.currentTarget.closest<HTMLElement>("[tabindex='-1']")?.focus({ preventScroll: true });
          onRetry();
        }}
      >
        <RefreshCw aria-hidden />
        Try again
      </Button>
    </div>
  );
}

/** Next to content that stays although it could not be loaded again. */
export function OutdatedNotice({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-2.5 text-label text-danger">
      <TriangleAlert aria-hidden className="mt-1 size-5 shrink-0" />
      {children}
    </p>
  );
}

interface FullPageStateProps {
  title: string;
  detail: ReactNode;
  /** Something is still going on, for example another attempt to reach the backend. */
  busy?: boolean;
  /** For whoever does not want to wait. */
  action?: ReactNode;
}

/** Takes the place of the whole application, shell included. */
export function FullPageState({ title, detail, busy = false, action }: FullPageStateProps) {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-9 p-6">
      <div role="status" className="flex max-w-xl flex-col items-center text-center">
        <LogoMark className="h-14" />
        <h1 className="mt-9 text-panel-title font-semibold">{title}</h1>
        <p className="mt-2.5 text-subtitle text-balance text-muted-foreground">{detail}</p>
        {busy && <LoaderCircle aria-hidden className="mt-9 size-7 animate-spin text-link" />}
      </div>
      {action}
    </main>
  );
}
